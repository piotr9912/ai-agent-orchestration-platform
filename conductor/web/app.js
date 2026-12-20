const el = (id) => document.getElementById(id);
const phases = {
  analysis: "Do analizy",
  retry: "Awaria rejestru",
  draft: "Do napisania",
  critique: "Do recenzji",
  review: "Twoja decyzja",
  approved: "Zatwierdzono",
  rejected: "Odrzucono",
};
const cases = [
  ["FV-408", 984000, 800000, false, true],
  ["FV-204", 1476000, 1476000, true, false],
  ["FV-315", 615000, 615000, false, false],
  ["FV-520", 410000, 455000, false, false],
];
let current = null,
  historyRows = [],
  editing = false,
  busy = false;
function msg(text, bad = false) {
  el("status").textContent = text;
  el("status").classList.toggle("bad", bad);
}
function node(tag, text) {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
}
function fill(c) {
  for (const k of ["invoice", "currency"]) el(k).value = c[k];
  for (const k of ["expected", "received"])
    el(k).value = (c[k] / 100).toFixed(2).replace(".", ",");
  for (const k of ["shared", "fail_once", "ai"]) el(k).checked = c[k];
}
function preset() {
  const [invoice, expected, received, shared, fail_once] =
    cases[el("preset").selectedIndex];
  fill({
    invoice,
    expected,
    received,
    shared,
    fail_once,
    currency: "PLN",
    ai: false,
  });
}
function cents(k) {
  const v = el(k).value.trim().replace(",", ".");
  if (!/^\d{1,11}(\.\d{1,2})?$/.test(v))
    throw Error(
      "Podaj kwotę bez spacji z maksymalnie dwoma miejscami po przecinku.",
    );
  return Math.round(Number(v) * 100);
}
function read() {
  return {
    invoice: el("invoice").value.trim(),
    currency: el("currency").value,
    expected: cents("expected"),
    received: cents("received"),
    shared: el("shared").checked,
    fail_once: el("fail_once").checked,
    ai: el("ai").checked,
  };
}
async function api(path, data) {
  const r = await fetch(
    "/runs" + path,
    data
      ? {
          method: "POST",
          body: JSON.stringify(data),
          headers: { "X-Conductor": "1", "Content-Type": "application/json" },
        }
      : {},
  );
  const result = await r.json();
  if (!r.ok)
    throw Error(
      typeof result.detail === "string"
        ? result.detail
        : "Sprawdź numer faktury i kwoty. Kwota faktury musi być dodatnia.",
    );
  return result;
}
function controls() {
  const s = current?.state;
  const final = ["approved", "rejected"].includes(s?.phase);
  const canStep = s && !editing && !final && s.phase !== "review";
  document
    .querySelectorAll("button,select,input,textarea")
    .forEach((n) => (n.disabled = busy));
  el("case")
    .querySelectorAll("input,select")
    .forEach((n) => (n.disabled = busy || !editing));
  el("edit").hidden = editing || final;
  el("submit").hidden = !editing;
  el("cancel").hidden = !editing || !s;
  el("submit").textContent = s
    ? "Zapisz i rozpocznij od nowa"
    : "Utwórz sprawę";
  el("presetLabel").hidden = !!s;
  el("formTitle").textContent = s
    ? editing
      ? "Edycja danych"
      : "Dane sprawy"
    : "Nowa sprawa";
  el("help").textContent =
    editing && s
      ? "Zapis wycofa bieżące wyniki i zachowa poprzednie wersje w historii."
      : "W trybie AI do lokalnej Ollamy trafiają ustalenia i notatka. Tryb reguł działa bez modelu.";
  el("run").hidden = el("step").hidden = !canStep;
  el("run").textContent =
    s?.phase === "retry" || s?.error
      ? "Ponów i kontynuuj"
      : "Uruchom do decyzji";
  el("export").disabled = busy || !s;
  el("decision").hidden = s?.phase !== "review" || editing;
  el("approved").disabled = busy || s?.critique?.verdict !== "OK";
}
function agent(id, name, done, now, error = false) {
  const box = el(id);
  box.className =
    "agent " + (error ? "fail" : done ? "done" : now ? "active" : "");
  box.replaceChildren(
    node("div", name),
    node(
      "small",
      error ? "Błąd" : done ? "✓ Gotowe" : now ? "Do wykonania" : "Oczekuje",
    ),
  );
}
function render() {
  const s = current?.state || {},
    p = s.phase;
  if (s.case) fill(s.case);
  else preset();
  el("title").textContent = current
    ? s.case.invoice + " · wersja " + current.version
    : "Przebieg sprawy";
  el("phase").textContent = s.error ? "Błąd modelu" : phases[p] || "Podgląd";
  agent("rec", "Uzgodnienie", s.reconciliation, p === "analysis");
  agent("risk", "Rachunek", s.risk, p === "analysis", s.risk?.error);
  agent("router", "Przydział", s.routing, false);
  agent("writer", "Autor", s.draft, p === "draft", s.error && p === "draft");
  agent(
    "critic",
    "Recenzent",
    s.critique,
    p === "critique",
    s.error && p === "critique",
  );
  agent("human", "Decyzja", s.decision, p === "review");
  el("facts").replaceChildren();
  for (const [name, value] of [
    ["R1", s.reconciliation?.text],
    ["R2", s.risk?.text || s.risk?.error],
    ["Zespół", s.routing && s.routing.priority + " · " + s.routing.team],
  ]) {
    if (value) {
      const div = node("div", "");
      div.append(node("b", name), document.createTextNode(value));
      el("facts").append(div);
    }
  }
  if (!s.reconciliation)
    el("facts").append(
      node(
        "p",
        "Uzgodnienie porówna kwoty, a równoległa kontrola sprawdzi flagę rachunku.",
      ),
    );
  el("draft").textContent = s.draft
    ? (s.case.ai ? "Qwen" : "Reguły") +
      " · " +
      s.draft.refs.join(" + ") +
      "\n" +
      s.draft.text
    : "";
  el("result").textContent = s.critique
    ? "Recenzent · " + s.critique.verdict + " · " + s.critique.comment
    : "";
  if (s.decision)
    el("result").append(node("p", phases[p] + " · " + s.decision.comment));
  el("comment").value = "";
  el("events").replaceChildren(
    ...historyRows
      .slice()
      .reverse()
      .map((r) => {
        const d = node("div", r.event);
        d.append(
          node(
            "small",
            "v" +
              r.version +
              " · " +
              new Date(r.created).toLocaleString("pl-PL"),
          ),
        );
        return d;
      }),
  );
  if (!current)
    el("events").append(
      node("p", "Tutaj zobaczysz zapis każdego zakończonego etapu."),
    );
  msg(
    s.error ||
      s.risk?.error ||
      {
        analysis: "Uruchom cały proces lub przejdź jeden etap.",
        review: "Sprawdź R1 i R2 przed decyzją.",
        approved: "Notatka zatwierdzona. Sprawa zamknięta.",
        rejected: "Notatka odrzucona. Sprawa zamknięta.",
      }[p] ||
      (p
        ? "Zapisano etap. Możesz kontynuować później."
        : "Wybierz scenariusz i kliknij „Utwórz sprawę”."),
    !!(s.error || s.risk?.error),
  );
  controls();
}
async function load(id) {
  const runs = await api("");
  if (id === undefined) id = runs[0]?.run || "";
  const rows = id ? await api("/" + id) : [];
  historyRows = rows;
  current = rows.at(-1) || null;
  editing = !current;
  el("runs").replaceChildren(
    new Option("Nowa sprawa", ""),
    ...runs.map(
      (r) =>
        new Option(
          r.state.case.invoice +
            " · " +
            phases[r.state.phase] +
            " · " +
            r.run.slice(0, 5),
          r.run,
        ),
    ),
  );
  el("runs").value = id;
  render();
}
async function task(fn) {
  if (busy) return;
  busy = true;
  controls();
  msg("Przetwarzanie…");
  try {
    await fn();
  } catch (err) {
    msg(err.message, true);
  } finally {
    busy = false;
    controls();
  }
}
function act(action, extra = {}) {
  return task(async () => {
    const r = await api("/" + current.run, {
      action,
      version: current.version,
      ...extra,
    });
    await load(r.run);
  });
}
el("case").onsubmit = (e) => {
  e.preventDefault();
  try {
    const c = read();
    if (current) act("revise", { case: c });
    else task(async () => load((await api("", c)).run));
  } catch (err) {
    msg(err.message, true);
  }
};
el("edit").onclick = () => {
  editing = true;
  controls();
  msg("Zapisz zmiany lub anuluj edycję.");
};
el("cancel").onclick = () => {
  editing = false;
  render();
};
el("preset").onchange = preset;
el("runs").onchange = () => task(() => load(el("runs").value));
el("refresh").onclick = () => task(() => load(current?.run));
el("new").onclick = () => task(() => load(""));
for (const key of ["run", "step"]) el(key).onclick = () => act(key);
for (const key of ["approved", "rejected"])
  el(key).onclick = () => act(key, { comment: el("comment").value });
el("export").onclick = () => {
  const link = node("a", "");
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(historyRows, null, 2)], {
      type: "application/json",
    }),
  );
  link.href = url;
  link.download = "Conductor-" + current.run.slice(0, 8) + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};
task(() => load());
