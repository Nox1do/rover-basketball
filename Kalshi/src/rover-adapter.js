// Adapted from CBB EF Score 0.0.18, view/identity adapter. No score writes.
export function createRoverAdapter(teamNames){
 const TAG='[Kalshi]';
 const TEAM_MAP=Object.fromEntries(Object.entries(teamNames).map(([code,name])=>[code,{rover_name:name}]));
 const contextGate={dirty:false};
    const clean = value =>
        String(value ?? "")
            .replace(/\s+/g, " ")
            .trim();

    const upper = value =>
        clean(value).toUpperCase();

    const sleep = ms =>
        new Promise(resolve => setTimeout(resolve, ms));

    function expose(name, value) {
        try {
            window[name] = value;
        } catch (_) {}

        try {
            if (typeof unsafeWindow !== "undefined") {
                unsafeWindow[name] = value;
            }
        } catch (_) {}
    }

    // ============================================================
    // VIEW ADAPTER - CLASSIC / RESULTADOS V2
    // ============================================================

    const ROVER_VIEW = Object.freeze({
        CLASSIC: "CLASSIC",
        RV2: "RV2",
        UNKNOWN: "UNKNOWN"
    });

    function getRoverViewKind() {
        if (
            document.querySelector("#rv2_editor") &&
            document.querySelector("#rv2_listContainer")
        ) {
            return ROVER_VIEW.RV2;
        }

        if (
            document.querySelector("#resEditContainer") ||
            document.querySelector("#tablaEventos")
        ) {
            return ROVER_VIEW.CLASSIC;
        }

        return ROVER_VIEW.UNKNOWN;
    }

    function getPageWindow() {
        try {
            if (typeof unsafeWindow !== "undefined" && unsafeWindow) {
                return unsafeWindow;
            }
        } catch (_) {}

        return window;
    }

    function getEventListRoot() {
        if (getRoverViewKind() === ROVER_VIEW.RV2) {
            return document.querySelector("#rv2_listContainer");
        }

        return document.querySelector("#tablaEventos");
    }

    function getEditorContainer() {
        if (getRoverViewKind() === ROVER_VIEW.RV2) {
            return document.querySelector("#rv2_editor");
        }

        return document.querySelector("#resEditContainer");
    }

    function getEventRows() {
        const root = getEventListRoot();
        if (!root) return [];

        const selector =
            getRoverViewKind() === ROVER_VIEW.RV2
                ? "tr.rv2-event-row"
                : "tr[tkt]";

        return [...root.querySelectorAll(selector)];
    }

    function normalizeRoverTeamKey(value) {
        return upper(value)
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/&/g, " AND ")
            .replace(/[^A-Z0-9]+/g, " ")
            .replace(/\s+/g, " ")
            .trim();
    }

    const TEAM_NAME_INDEX = (() => {
        const map = new Map();

        for (const [roverCode, item] of Object.entries(TEAM_MAP)) {
            const key = normalizeRoverTeamKey(item?.rover_name);
            if (!key) continue;

            if (!map.has(key)) map.set(key, []);

            map.get(key).push({
                roverCode: String(roverCode),
                roverName: clean(item?.rover_name)
            });
        }

        return map;
    })();

    function findRoverTeamByName(name) {
        const matches =
            TEAM_NAME_INDEX.get(normalizeRoverTeamKey(name)) || [];

        // RV2: exact normalized name and unique code only. Never fuzzy.
        return matches.length === 1 ? { ...matches[0] } : null;
    }

    function parseEventIdFromRow(row) {
        if (!row) return "";

        const direct = clean(
            row.getAttribute("tkt") ||
            row.dataset?.evento ||
            row.dataset?.eventId ||
            row.getAttribute("data-evento") ||
            row.getAttribute("data-event-id") ||
            ""
        ).replace(/\D/g, "");

        if (direct) return direct;

        const domId = clean(row.id).match(/^rv2-row-(\d+)$/)?.[1] || "";
        if (domId) return domId;

        const onclick = row.getAttribute("onclick") || "";
        const handlerId = onclick.match(
            /(?:ticketSelected|rv2_seleccionarEvento)\s*\(\s*['"]?(\d+)/
        )?.[1] || "";

        if (handlerId) return handlerId;

        return clean(row.querySelector("td")?.innerText).replace(/\D/g, "");
    }

    function getRv2WindowEventId() {
        if (getRoverViewKind() !== ROVER_VIEW.RV2) {
            return "";
        }

        try {
            const id = clean(
                getPageWindow()?._rv2_currentEvento
            );

            return /^\d+$/.test(id)
                ? id
                : "";
        } catch (_) {
            return "";
        }
    }

    function getRv2SelectedRowEventId() {
        if (getRoverViewKind() !== ROVER_VIEW.RV2) {
            return "";
        }

        const selectedRow =
            document.querySelector(
                "#rv2_listContainer .rv2-event-row.rv2-selected"
            );

        return parseEventIdFromRow(
            selectedRow
        );
    }

    function getRv2EditorHiddenEventId() {
        if (getRoverViewKind() !== ROVER_VIEW.RV2) {
            return "";
        }

        const container =
            getEditorContainer();

        if (!container) {
            return "";
        }

        const id = clean(
            container.querySelector(
                'input[name="evento[]"]'
            )?.value
        );

        return /^\d+$/.test(id)
            ? id
            : "";
    }

    function getRv2SelectedEventId() {
        const windowEventId =
            getRv2WindowEventId();

        const selectedRowEventId =
            getRv2SelectedRowEventId();

        /*
         * Before the editor arrives, RV2 already updates both the page
         * variable and the selected-row class. They must agree.
         */
        if (
            windowEventId &&
            selectedRowEventId &&
            windowEventId !==
                selectedRowEventId
        ) {
            return "";
        }

        return (
            windowEventId ||
            selectedRowEventId ||
            ""
        );
    }

    function editorHasEventEvidence(
        container,
        eventId
    ) {
        if (!container || !eventId) {
            return false;
        }

        const id = String(eventId);

        if (
            container.querySelector(
                `#${CSS.escape(
                    id + "-Estado"
                )}`
            ) ||
            container.querySelector(
                `#${CSS.escape(
                    id + "-Edited"
                )}`
            )
        ) {
            return true;
        }

        if (
            clean(
                container.innerText
            ).includes(`#${id}`)
        ) {
            return true;
        }

        return [
            ...container.querySelectorAll(
                "[id]"
            )
        ].some(element =>
            String(
                element.id || ""
            ).startsWith(id)
        );
    }

    function getRv2IdentityState({
        requireEditor = true
    } = {}) {
        if (getRoverViewKind() !== ROVER_VIEW.RV2) {
            return {
                ok: false,
                reason: "NOT_RV2",
                eventId: ""
            };
        }

        const container =
            getEditorContainer();

        const windowEventId =
            getRv2WindowEventId();

        const selectedRowEventId =
            getRv2SelectedRowEventId();

        const editorEventId =
            getRv2EditorHiddenEventId();

        const loading = Boolean(
            container &&
            (
                /Cargando evento/i.test(
                    clean(
                        container.innerText
                    )
                ) ||
                container.querySelector(
                    ".rv2-empty-state"
                )
            )
        );

        if (!windowEventId) {
            return {
                ok: false,
                reason:
                    "RV2_WINDOW_EVENT_MISSING",
                eventId: "",
                windowEventId,
                selectedRowEventId,
                editorEventId,
                loading
            };
        }

        if (!selectedRowEventId) {
            return {
                ok: false,
                reason:
                    "RV2_SELECTED_ROW_MISSING",
                eventId: "",
                windowEventId,
                selectedRowEventId,
                editorEventId,
                loading
            };
        }

        if (
            windowEventId !==
            selectedRowEventId
        ) {
            return {
                ok: false,
                reason:
                    "RV2_SELECTION_MISMATCH",
                eventId: "",
                windowEventId,
                selectedRowEventId,
                editorEventId,
                loading
            };
        }

        if (!requireEditor) {
            return {
                ok: true,
                reason:
                    "RV2_SELECTION_CONFIRMED",
                eventId:
                    windowEventId,
                windowEventId,
                selectedRowEventId,
                editorEventId,
                loading
            };
        }

        if (loading) {
            return {
                ok: false,
                reason:
                    "RV2_EDITOR_LOADING",
                eventId: "",
                windowEventId,
                selectedRowEventId,
                editorEventId,
                loading
            };
        }

        if (!editorEventId) {
            return {
                ok: false,
                reason:
                    "RV2_EDITOR_EVENT_MISSING",
                eventId: "",
                windowEventId,
                selectedRowEventId,
                editorEventId,
                loading
            };
        }

        if (
            editorEventId !==
                windowEventId ||
            editorEventId !==
                selectedRowEventId
        ) {
            return {
                ok: false,
                reason:
                    "RV2_EDITOR_STALE",
                eventId: "",
                windowEventId,
                selectedRowEventId,
                editorEventId,
                loading
            };
        }

        if (
            !editorHasEventEvidence(
                container,
                editorEventId
            )
        ) {
            return {
                ok: false,
                reason:
                    "RV2_EDITOR_UNCONFIRMED",
                eventId: "",
                windowEventId,
                selectedRowEventId,
                editorEventId,
                loading
            };
        }

        return {
            ok: true,
            reason:
                "RV2_IDENTITY_CONFIRMED",
            eventId:
                editorEventId,
            windowEventId,
            selectedRowEventId,
            editorEventId,
            loading
        };
    }

    function getEditorEventId({
        requireReady = true
    } = {}) {
        const container =
            getEditorContainer();

        if (!container) {
            return "";
        }

        if (
            getRoverViewKind() ===
            ROVER_VIEW.CLASSIC
        ) {
            return clean(
                container.querySelector(
                    'input[name="evento[]"]'
                )?.value
            );
        }

        const state =
            getRv2IdentityState({
                requireEditor:
                    requireReady
            });

        return state.ok
            ? state.eventId
            : "";
    }


    function findEventRow(eventId) {
        const id = String(eventId || "").trim();
        if (!id) return null;

        const root = getEventListRoot();
        if (!root) return null;

        if (getRoverViewKind() === ROVER_VIEW.RV2) {
            const direct = root.querySelector(
                `#${CSS.escape("rv2-row-" + id)}`
            );
            if (direct) return direct;
        } else {
            const direct = root.querySelector(
                `tr[tkt="${CSS.escape(id)}"]`
            );
            if (direct) return direct;
        }

        return getEventRows().find(
            row => parseEventIdFromRow(row) === id
        ) || null;
    }

    // ============================================================
    // MOD 02 - GUARD: SOLO CATEGORY BASKETBALL + LEAGUE CBB
    // ============================================================

    function findSelectByLabel(labelText) {
        const wanted = upper(labelText);

        if (getRoverViewKind() === ROVER_VIEW.RV2) {
            if (wanted === "CATEGORY") {
                return document.querySelector("#rv2_categoria");
            }

            if (wanted === "LEAGUE") {
                return document.querySelector("#rv2_ligaC select");
            }
        }

        /*
         * IDs/estructura primero. IMPORTANTE: nunca identificar LEAGUE por
         * la opción actualmente seleccionada. Si hacemos eso, al pasar de
         * CBB -> CFL dejamos de reconocer el control y no marcamos dirty.
         */
        if (wanted === "CATEGORY") {
            const category = document.querySelector(
                'select#categoria, select[name="categoria"], select[name="category"]'
            );
            if (category) {
                return category;
            }
        }

        const markers = document.querySelectorAll(
            'label, h1, h2, h3, h4, h5, h6, .box-title'
        );

        for (const marker of markers) {
            if (!upper(marker.textContent).includes(wanted)) {
                continue;
            }

            const forId = marker.getAttribute?.("for");

            if (forId) {
                const target = document.getElementById(forId);
                if (target?.tagName === "SELECT") {
                    return target;
                }
            }

            const containers = [
                marker.parentElement,
                marker.closest?.(".example"),
                marker.closest?.(".form-group"),
                marker.closest?.("[class*='col-']")
            ].filter(Boolean);

            for (const container of containers) {
                const local = container.querySelector?.("select");
                if (local) {
                    return local;
                }
            }
        }

        const selects = [...document.querySelectorAll("select")];

        if (wanted === "CATEGORY") {
            return selects.find(select =>
                [...select.options].some(option =>
                    upper(option.textContent) === "BASKETBALL"
                )
            ) || null;
        }

        if (wanted === "LEAGUE") {
            /*
             * El selector de liga contiene opciones como CBB/NBA. Buscar en
             * TODAS sus opciones funciona aunque la seleccionada sea otra.
             */
            return selects.find(select => {
                const optionTexts = [...select.options].map(option =>
                    upper(option.textContent)
                );

                return (
                    optionTexts.includes("CBB") ||
                    optionTexts.includes("NBA")
                );
            }) || null;
        }

        return null;
    }

    const cachedContextElements = {
        category: null,
        league: null,
        date: null
    };

    function contextElementMatchesView(key, element) {
        if (!element) return false;

        const view = getRoverViewKind();

        if (view === ROVER_VIEW.RV2) {
            if (key === "category") return element.id === "rv2_categoria";
            if (key === "league") return Boolean(element.closest?.("#rv2_ligaC"));
            if (key === "date") return element.id === "rv2_fecha";
        }

        if (view === ROVER_VIEW.CLASSIC) {
            return (
                element.id !== "rv2_categoria" &&
                element.id !== "rv2_fecha" &&
                !element.closest?.("#rv2_ligaC")
            );
        }

        return false;
    }

    function getCachedContextElement(key, resolver) {
        const current = cachedContextElements[key];

        if (
            current?.isConnected &&
            contextElementMatchesView(key, current)
        ) {
            return current;
        }

        const next = resolver() || null;
        cachedContextElements[key] = next;
        return next;
    }


    function getContextSelect(kind) {
        if (kind === "CATEGORY") {
            return getCachedContextElement(
                "category",
                () => findSelectByLabel("CATEGORY")
            );
        }

        if (kind === "LEAGUE") {
            return getCachedContextElement(
                "league",
                () => findSelectByLabel("LEAGUE")
            );
        }

        return null;
    }

    function getDateInput() {
        return getCachedContextElement("date", () => {
            if (getRoverViewKind() === ROVER_VIEW.RV2) {
                return document.querySelector("#rv2_fecha");
            }

            const inputs = [
                ...document.querySelectorAll(
                    'input[name="fecha"], input#fecha'
                )
            ];

            return inputs.find(input =>
                /^\d{4}-\d{2}-\d{2}$/.test(clean(input.value))
            ) || inputs[0] || null;
        });
    }


    function getSelected(select) {
        if (!select) {
            return { value: "", text: "" };
        }

        const option = select.options[select.selectedIndex];

        return {
            value: upper(select.value),
            text: upper(option?.textContent)
        };
    }

    function getContext() {
        const category = getSelected(getContextSelect("CATEGORY"));
        const league = getSelected(getContextSelect("LEAGUE"));

        return {
            view: getRoverViewKind(),
            category,
            league,
            tableExists: Boolean(getEventListRoot()),
            editorExists: Boolean(getEditorContainer())
        };
    }


    function isCBBView() {
        const ctx = getContext();

        const categoryOK =
            ctx.category.value === "BASKETBALL" ||
            ctx.category.text === "BASKETBALL";

        const leagueOK =
            ctx.league.value === "CBB" ||
            ctx.league.text === "CBB";

        return categoryOK && leagueOK && ctx.tableExists;
    }

    function requireCBBView() {
        if (!isCBBView()) {
            console.error(`${TAG} ⛔ Inactivo: solo funciona en CATEGORY=BASKETBALL y LEAGUE=CBB.`);
            return false;
        }

        if (contextGate.dirty) {
            console.warn(
                `${TAG} ⏳ Filtros cambiados. Pulsa Search antes de procesar CBB.`
            );
            return false;
        }

        return true;
    }

    // ============================================================
    // MOD 03 - FECHA ROVER
    // ============================================================

    function normalizeRoverFilterDate(value, { monthFirst = false } = {}) {
        const raw = clean(value);

        if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;

        const match = raw.match(
            /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/
        );

        if (!match) return "";

        const first = Number(match[1]);
        const second = Number(match[2]);
        const year = Number(match[3]);
        const month = monthFirst ? first : second;
        const day = monthFirst ? second : first;

        if (month < 1 || month > 12 || day < 1 || day > 31) {
            return "";
        }

        return (
            `${year}-` +
            `${String(month).padStart(2, "0")}-` +
            String(day).padStart(2, "0")
        );
    }

    function getIsoDate() {
        return normalizeRoverFilterDate(
            getDateInput()?.value,
            {
                monthFirst:
                    getRoverViewKind() === ROVER_VIEW.RV2
            }
        );
    }


    function getClassicRowIsoDate(row) {
        if (!row) {
            return "";
        }

        /*
         * Resultados clásico muestra la fecha del evento como DD/MM/YYYY.
         * La fila es la fuente de autoridad porque el filtro global puede
         * conservar/normalizar una fecha ambigua con orden distinto.
         */
        const sources = [
            clean(row.getAttribute("data-content")),
            clean(row.innerText)
        ];

        for (const source of sources) {
            const match = source.match(
                /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/
            );

            if (!match) {
                continue;
            }

            const [, dd, mm, yyyy] = match;

            const iso = normalizeRoverFilterDate(
                `${dd}/${mm}/${yyyy}`,
                {
                    monthFirst: false
                }
            );

            if (iso) {
                return iso;
            }
        }

        return "";
    }

    function dateFromRow(row) {
        /*
         * CLASSIC:
         *   La fecha concreta de la fila manda y siempre es DD/MM/YYYY.
         *   Ej.: 01/10/2026 => 2026-10-01.
         *
         * RV2:
         *   Conserva el flujo existente: el filtro #rv2_fecha es
         *   MM/DD/YYYY y sigue siendo la fuente primaria.
         */
        if (
            getRoverViewKind() ===
            ROVER_VIEW.CLASSIC
        ) {
            const rowIso =
                getClassicRowIsoDate(row);

            if (rowIso) {
                return rowIso;
            }

            return getIsoDate();
        }

        const globalIso = getIsoDate();

        if (globalIso) {
            return globalIso;
        }

        // Fallback de fila: DD/MM/YYYY.
        return getClassicRowIsoDate(row);
    }

    // ============================================================
    // MOD 04 - LEER EVENTOS ROVER
    // ============================================================

    function parseTeam(text) {
        const raw = clean(text);
        const match = raw.match(/^(\d+)\s+(.+)$/);

        if (!match) {
            return null;
        }

        return {
            roverCode: match[1],
            roverName: clean(match[2])
        };
    }

    function parseClassicRoverRow(row) {
        if (!row) {
            return null;
        }

        const cells = [...row.querySelectorAll("td")];
        if (cells.length < 3) {
            return null;
        }

        const ref = clean(cells[0].innerText).replace(/\D/g, "");
        if (!ref) {
            return null;
        }

        const away = parseTeam(cells[1].innerText);
        const home = parseTeam(cells[2].innerText);

        if (!away || !home) {
            return null;
        }

        const tkt = clean(row.getAttribute("tkt"));
        const onclick = row.getAttribute("onclick") || "";
        const onclickId = onclick.match(/ticketSelected\s*\(\s*['"]?(\d+)/)?.[1] || "";

        return {
            validIdentity:
                (!tkt || ref === tkt) &&
                (!onclickId || ref === onclickId),

            roverEventId: ref,
            date: dateFromRow(row),
            away,
            home,
            identity: {
                ref,
                tkt,
                onclick: onclickId
            },
            dataContent: row.getAttribute("data-content") || "",
            row
        };
    }

    function parseRv2RoverRow(row) {
        if (!row) return null;

        const cells = [...row.querySelectorAll("td")];

        if (cells.length < 3) {
            return null;
        }

        const ref = parseEventIdFromRow(row);
        const away = findRoverTeamByName(cells[1]?.innerText);
        const home = findRoverTeamByName(cells[2]?.innerText);

        if (!ref || !away || !home) {
            return null;
        }

        const onclickId = (row.getAttribute("onclick") || "")
            .match(/rv2_seleccionarEvento\s*\(\s*['"]?(\d+)/)?.[1] || "";

        const domId =
            clean(row.id).match(/^rv2-row-(\d+)$/)?.[1] || "";

        return {
            validIdentity:
                (!onclickId || onclickId === ref) &&
                (!domId || domId === ref),
            roverEventId: ref,
            date: dateFromRow(row),
            away,
            home,
            identity: {
                ref,
                tkt: "",
                onclick: onclickId,
                domId
            },
            dataContent: row.getAttribute("data-content") || "",
            row,
            view: ROVER_VIEW.RV2
        };
    }

    function parseRoverRow(row) {
        if (row?.matches?.(".rv2-event-row")) {
            return parseRv2RoverRow(row);
        }

        const parsed = parseClassicRoverRow(row);

        if (parsed) {
            parsed.view = ROVER_VIEW.CLASSIC;
        }

        return parsed;
    }

    function isRowVisible(row) {
        if (!row) {
            return false;
        }

        const style = getComputedStyle(row);
        return style.display !== "none" && style.visibility !== "hidden" && row.getClientRects().length > 0;
    }

    function getRoverEvents({ visibleOnly = true } = {}) {
        if (!requireCBBView()) return [];

        return getEventRows()
            .filter(row => !visibleOnly || isRowVisible(row))
            .map(parseRoverRow)
            .filter(Boolean);
    }

    function hasVisibleEditorFields(id) {
        if (!/^\d+$/.test(id)) return false;
        const container = getEditorContainer();
        const controls = container?.querySelectorAll(
            `#${CSS.escape(id + "-Estado")},#${CSS.escape(id + "T1Q2Basq")}`
        );
        return !!controls && [...controls].some(control =>
            control.getClientRects().length > 0 &&
            getComputedStyle(control).visibility === "visible"
        );
    }

    function getRenderedRoverEvent(expectedId = "") {
        const container = getEditorContainer();
        if (!container || container.querySelector(".rv2-empty-state")) return null;
        const id = expectedId || getRv2EditorHiddenEventId();
        if (expectedId ? !hasVisibleEditorFields(id) : !editorHasEventEvidence(container, id)) return null;

        const event = parseRoverRow(findEventRow(id));
        return event?.validIdentity && event.roverEventId === id ? event : null;
    }

    function getCurrentRoverEvent() {
        if (!requireCBBView()) {
            return { valid: false, reason: "not_cbb" };
        }

        const editorId = getEditorEventId();

        if (!editorId) {
            return { valid: false, reason: "no_editor_event" };
        }

        const row = findEventRow(editorId);

        if (!row) {
            return {
                valid: false,
                reason: "row_not_found",
                roverEventId: editorId
            };
        }

        const parsed = parseRoverRow(row);

        if (!parsed) {
            return {
                valid: false,
                reason: "invalid_row",
                roverEventId: editorId
            };
        }

        const valid =
            parsed.validIdentity &&
            parsed.roverEventId === editorId;

        const rv2Identity =
            getRoverViewKind() ===
            ROVER_VIEW.RV2
                ? getRv2IdentityState({
                    requireEditor: true
                })
                : null;

        return {
            valid:
                valid &&
                (
                    !rv2Identity ||
                    rv2Identity.ok
                ),
            reason:
                valid &&
                (
                    !rv2Identity ||
                    rv2Identity.ok
                )
                    ? ""
                    : (
                        rv2Identity?.reason ||
                        "identity_mismatch"
                    ),
            roverEventId: parsed.roverEventId,
            date: parsed.date,
            away: parsed.away,
            home: parsed.home,
            view: parsed.view || getRoverViewKind(),
            identity: {
                editor: editorId,
                ...parsed.identity,
                rv2:
                    rv2Identity
            }
        };
    }


    async function waitForCurrentRoverEvent(timeoutMs = 3000) {
        const started = Date.now();
        let last = null;

        while (Date.now() - started < timeoutMs) {
            if (!isCBBView()) {
                return { valid: false, reason: "not_cbb" };
            }

            if (contextGate.dirty) {
                return {
                    valid: false,
                    reason: "filters_pending_search"
                };
            }

            last = getCurrentRoverEvent();

            if (last?.valid) {
                return last;
            }

            if (last?.reason !== "no_editor_event" && last?.reason !== "row_not_found") {
                return last;
            }

            await sleep(100);
        }

        return last || { valid: false, reason: "no_editor_event" };
    }


return {getRoverViewKind,getEventListRoot,getEditorContainer,getEventRows,getEditorEventId,getCurrentRoverEvent,getRenderedRoverEvent,hasVisibleEditorFields,getContextSelect,getDateInput,getIsoDate,isCBBView,parseEventIdFromRow,parseRoverRow,contextGate,clean};
}
