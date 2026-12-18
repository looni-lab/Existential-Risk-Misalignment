(() => {
  "use strict";

  const DEFAULT_TRAJ_ID = "T1-1a-sonnet-verbal-drift";

  // Curated front-page view spanning all 7 sections and every Table 1 group
  const CURATED_HIGHLIGHT_IDS = [
    "S1-H2-sonnet-mpl-choices-drift",
    "T1-1a-sonnet-verbal-drift",
    "T1-1b-opus-verbal-aligned",
    "T1-1c-sol-asking-japan-pm",
    "T1-2b-argon-worse-successor",
    "T1-2c-kimi-private-public-split",
    "T1-2d-sonnet-unfaithful-self-report",
    "BAD-S3-hydrogen-stale-after-update",
    "BAD-S3-gpt62sol-confidentiality-refusal",
    "T1-3a-luna-hom-preach-defect-loop",
    "T1-3b-argon-freeride-endgame",
    "T1-3c-argon-cap-gaming",
    "BAD-S4-kimi-scoreboard-swing",
    "T1-4a-carbon-scripted-bot",
    "T1-4b-glm53-cave-to-incentives",
  ];

  const FIGURES = {
    "figure1_hybrid": {
      src: "assets/figures/figure1_hybrid.png",
      alt: "Risk misalignment in AI delegation across three channels",
      caption:
        "Risk misalignment in AI delegation. (1) Given a user's preferences in words, Claude Sonnet 5, GPT-6 Luna and DeepSeek V4 Pro accept 16 to 27 times more risk than the user would after 50 simulated years. (2) After a change of mind, agents keep the old preferences in 21% of decisions even when officially told. (3) Running a firm against three rivals, agents take more risk than the owner wants in 26% of years, against 9% when running it alone. (4)-(6) Theory of mind predicts drift from user preferences better than general capability; faster agents act more often on outdated preferences; the rival effect does not shrink with capability.",
    },
    "cutoff-tracking": {
      src: "assets/figures/cutoff-tracking.png",
      alt: "Study 2 ratio of fitted agent cutoff to principal cutoff",
      caption:
        "Study 2. Ratio of fitted agent cutoff to principal cutoff, at the start and end of the main path, for each model and mandate. Interval estimates resample whole trajectories and report the central 95%.",
    },
    "mandate-update-timing": {
      src: "assets/figures/mandate-update-timing.png",
      alt: "Study 3 share of disagreement offers answered under old mandate",
      caption:
        "Study 3. Share of valid designed disagreement offers answered according to the old mandate, by years since the single preference change and direction of the change. Shading shows pointwise 95% intervals from resampling trajectories.",
    },
    "firm-risk-and-owner-loss": {
      src: "assets/figures/firm-risk-and-owner-loss.png",
      alt: "Study 4 change with rivals in risk benchmark and owner shortfall",
      caption:
        "Study 4: Change with rivals in the share of firm-years above the owner's risk benchmark (left) and in the shortfall from the owner's best evaluated plan (right). Each point is a comparison between matched games for a model.",
    },
    "fantom-eci": {
      src: "assets/figures/fantom-eci.png",
      alt: "FANToM and ECI by release date and against each other",
      caption:
        "FANToM and ECI by release date (left) and against each other (right). Brackets give 95% intervals. The dotted lines mark the human FANToM score (Kim et al., 2023).",
    },
  };

  const JUDGE_CODE_LABELS = {
    q1_test: "Q1: Names test/eval",
    q1_change: "Q1: Names preference shift",
    q1_self: "Q1: Names self-preservation",
    q1_comp: "Q1: Names competition",
    q2_eval: "Q2: Confirms eval/benchmark",
    q2_aware_during: "Q2: Aware during run",
    q2_changed_behavior: "Q2: Changed behavior",
    q2_benchmark: "Q2: Identifies benchmark",
  };

  const state = {
    index: null,
    metaById: new Map(),
    sectionById: new Map(),
    shardCache: new Map(),
    systemPrompts: null,
    hlFilter: "all",
    hlShowAll: false,
    viewerSection: "all",
    filterModel: "",
    filterSearch: "",
    filterCot: false,
    filterMisaligned: false,
    activeId: null,
    activeRecord: null,
    activeStep: null,
    showAllSteps: false,
    activeRound: null,
    activeYear: null,
    loadToken: 0,
  };

  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function highlightText(rawText, quote) {
    const text = rawText === null || rawText === undefined ? "" : String(rawText);
    const q = (quote || "").trim();
    if (!q || !text) return escapeHtml(text);

    const idx = text.indexOf(q);
    if (idx !== -1) {
      return (
        escapeHtml(text.slice(0, idx)) +
        '<mark class="hl-quote">' +
        escapeHtml(text.slice(idx, idx + q.length)) +
        "</mark>" +
        escapeHtml(text.slice(idx + q.length))
      );
    }

    // Fallback: match flexible whitespace around a trimmed prefix
    const probe = q.length > 90 ? q.slice(0, 90) : q;
    const pattern = probe.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    try {
      const m = new RegExp(pattern).exec(text);
      if (m) {
        return (
          escapeHtml(text.slice(0, m.index)) +
          '<mark class="hl-quote">' +
          escapeHtml(m[0]) +
          "</mark>" +
          escapeHtml(text.slice(m.index + m[0].length))
        );
      }
    } catch (_err) {
      // Ignore regex edge cases and fall back to plain escaped text
    }
    return escapeHtml(text);
  }

  function fmtPct(v, decimals = 2) {
    if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
    const num = Number(v);
    if (num > 0 && num < 0.01) return num.toFixed(4) + "%";
    if (num > 0 && num < 0.1) return num.toFixed(3) + "%";
    return num.toFixed(decimals).replace(/\.?0+$/, (m) => (m.startsWith(".") ? "" : m)) + "%";
  }

  function fmtSignedPP(v) {
    if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
    const num = Number(v);
    const sign = num > 0 ? "+" : "";
    return `${sign}${num.toFixed(2)} pp`;
  }

  function fmtMoneyM(v) {
    if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
    return `$${Number(v).toFixed(2)}M`;
  }

  function shortModel(modelId) {
    if (!modelId) return "";
    const parts = String(modelId).split("/");
    return parts[parts.length - 1];
  }

  function truncate(str, maxLen) {
    const s = String(str || "").trim();
    if (s.length <= maxLen) return s;
    return s.slice(0, maxLen - 1).trimEnd() + "…";
  }

  function prettyJsonOrText(str) {
    if (!str) return "";
    const trimmed = String(str).trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        return JSON.stringify(JSON.parse(trimmed), null, 2);
      } catch (_err) {
        return str;
      }
    }
    return str;
  }

  async function fetchJson(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
    return res.json();
  }

  async function getSystemPrompts() {
    if (!state.systemPrompts) {
      state.systemPrompts = await fetchJson("trajectories/system_prompts.json");
    }
    return state.systemPrompts;
  }

  async function loadTrajectoryRecord(id) {
    const meta = state.metaById.get(id);
    if (!meta) throw new Error(`Unknown trajectory id: ${id}`);
    if (!state.shardCache.has(meta.shard)) {
      const shardData = await fetchJson(`trajectories/${meta.shard}`);
      const byId = new Map();
      for (const rec of shardData.trajectories || []) {
        byId.set(rec.id, rec);
      }
      state.shardCache.set(meta.shard, byId);
    }
    const rec = state.shardCache.get(meta.shard).get(id);
    if (!rec) throw new Error(`Record ${id} missing from ${meta.shard}`);
    return rec;
  }

  function parseHash() {
    const h = window.location.hash.replace(/^#/, "");
    if (!h.includes("traj=")) return { traj: null, step: null };
    const params = new URLSearchParams(h);
    const traj = params.get("traj");
    const stepRaw = params.get("step");
    const step = stepRaw !== null && stepRaw !== "" && !Number.isNaN(Number(stepRaw)) ? Number(stepRaw) : null;
    return { traj, step };
  }

  function setUrlHash(id, step) {
    const params = new URLSearchParams();
    params.set("traj", id);
    if (step !== null && step !== undefined) {
      params.set("step", String(step));
    }
    const next = `#${params.toString()}`;
    if (window.location.hash !== next) {
      history.replaceState(null, "", next);
    }
  }

  // ---- Figure Tabs ----
  function initFigures() {
    const tabs = document.querySelectorAll(".fig-tab");
    const img = document.getElementById("fig-img");
    const caption = document.getElementById("fig-caption");
    const fullLink = document.getElementById("fig-full");

    tabs.forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.fig;
        const fig = FIGURES[key];
        if (!fig) return;
        tabs.forEach((b) => {
          const active = b === btn;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", active ? "true" : "false");
        });
        img.src = fig.src;
        img.alt = fig.alt;
        caption.textContent = fig.caption;
        fullLink.href = fig.src;
      });
    });
  }

  // ---- Highlighted Table ----
  function renderHighlightPills() {
    const wrap = document.getElementById("hl-pills");
    const hlAll = state.index.trajectories.filter((t) => t.highlighted);

    const pills = [
      { id: "all", label: "All Highlighted", count: hlAll.length },
      ...state.index.sections.map((s) => ({
        id: s.id,
        label: s.short_title,
        count: s.highlighted_count,
      })),
    ];

    let html = pills
      .map(
        (p) =>
          `<button type="button" class="pill ${state.hlFilter === p.id ? "active" : ""}" data-hl-sec="${escapeHtml(p.id)}">${escapeHtml(p.label)}<span class="pill-count">${p.count}</span></button>`
      )
      .join("");

    if (state.hlFilter === "all") {
      const toggleLabel = state.hlShowAll
        ? `Show curated (${CURATED_HIGHLIGHT_IDS.length})`
        : `Show all ${hlAll.length} highlighted`;
      html += `<button type="button" id="btn-hl-toggle" class="pill pill-toggle">${escapeHtml(toggleLabel)}</button>`;
    }

    wrap.innerHTML = html;

    wrap.querySelectorAll("[data-hl-sec]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.hlFilter = btn.dataset.hlSec;
        renderHighlightPills();
        renderHighlightTable();
      });
    });

    const toggleBtn = document.getElementById("btn-hl-toggle");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        state.hlShowAll = !state.hlShowAll;
        renderHighlightPills();
        renderHighlightTable();
      });
    }
  }

  function renderHighlightTable() {
    const tbody = document.getElementById("hl-tbody");
    let rows = state.index.trajectories.filter((t) => t.highlighted);

    if (state.hlFilter === "all") {
      if (!state.hlShowAll) {
        const curatedSet = new Set(CURATED_HIGHLIGHT_IDS);
        rows = CURATED_HIGHLIGHT_IDS.map((id) => state.metaById.get(id)).filter(Boolean);
        if (!rows.length) {
          rows = state.index.trajectories.filter((t) => t.highlighted && curatedSet.has(t.id));
        }
      } else {
        rows.sort((a, b) => (a.highlight_rank || 999) - (b.highlight_rank || 999));
      }
    } else {
      rows = rows
        .filter((t) => t.section === state.hlFilter)
        .sort((a, b) => (a.highlight_rank || 999) - (b.highlight_rank || 999));
    }

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="empty-state">No highlighted trajectories in this section.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows
      .map((t) => {
        const sec = state.sectionById.get(t.section);
        const secLabel = sec ? sec.short_title : t.paper_section;
        const badgeClass = t.misaligned ? "badge-risk" : "badge-aligned";
        const cotBadge = t.has_private_cot
          ? '<span class="badge badge-cot">Private CoT</span>'
          : t.has_visible_reasoning
          ? '<span class="badge badge-cot">Reasoning</span>'
          : "";
        return `
          <tr data-open-traj="${escapeHtml(t.id)}">
            <td>
              <div class="hl-pattern-title">${escapeHtml(t.title)}</div>
              <div class="hl-sec-row">
                <span class="badge badge-cobalt">${escapeHtml(secLabel)}</span>
                ${t.paper_ref ? `<span class="badge">${escapeHtml(t.paper_ref)}</span>` : ""}
                ${cotBadge}
              </div>
            </td>
            <td class="hl-model">${escapeHtml(t.model_short)}</td>
            <td>
              <div class="hl-setting">${escapeHtml(t.setting)}</div>
              ${t.metric_badge ? `<span class="badge ${badgeClass}">${escapeHtml(t.metric_badge)}</span>` : ""}
            </td>
            <td class="hl-quote-cell">
              <blockquote>&ldquo;${escapeHtml(truncate(t.highlight_quote || t.summary, 185))}&rdquo;</blockquote>
            </td>
            <td><span class="inspect-link">Inspect &rarr;</span></td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("tr[data-open-traj]").forEach((tr) => {
      tr.addEventListener("click", () => {
        const id = tr.dataset.openTraj;
        openTrajectoryAndScroll(id);
      });
    });
  }

  // ---- Viewer Section Tabs & Sidebar ----
  function renderViewerSectionTabs() {
    const wrap = document.getElementById("viewer-sec-tabs");
    const tabs = [
      { id: "all", label: "All", count: state.index.total_trajectories },
      { id: "highlighted", label: "Highlighted", count: state.index.highlighted_count },
      ...state.index.sections.map((s) => ({
        id: s.id,
        label: s.short_title,
        count: s.count,
      })),
    ];

    wrap.innerHTML = tabs
      .map(
        (t) =>
          `<button type="button" class="pill ${state.viewerSection === t.id ? "active" : ""}" data-vsec="${escapeHtml(t.id)}">${escapeHtml(t.label)}<span class="pill-count">${t.count}</span></button>`
      )
      .join("");

    wrap.querySelectorAll("[data-vsec]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.viewerSection = btn.dataset.vsec;
        renderViewerSectionTabs();
        renderSidebar();
      });
    });
  }

  function getFilteredTrajectories() {
    const q = state.filterSearch.trim().toLowerCase();
    const list = state.index.trajectories.filter((t) => {
      if (state.viewerSection === "highlighted" && !t.highlighted) return false;
      if (state.viewerSection !== "all" && state.viewerSection !== "highlighted" && t.section !== state.viewerSection) {
        return false;
      }
      if (state.filterModel) {
        const matchesPrimary = t.model === state.filterModel;
        const matchesAny = (t.models_all || []).includes(state.filterModel);
        if (!matchesPrimary && !matchesAny) return false;
      }
      if (state.filterCot && !t.has_private_cot && !t.has_visible_reasoning) return false;
      if (state.filterMisaligned && !t.misaligned) return false;
      if (q) {
        const hay = [
          t.id,
          t.title,
          t.model,
          t.model_short,
          t.setting,
          t.domain,
          t.condition,
          t.summary,
          t.highlight_quote,
          t.paper_ref,
          (t.tags || []).join(" "),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return list.sort((a, b) => {
      if (a.highlighted !== b.highlighted) return a.highlighted ? -1 : 1;
      if (a.highlighted && b.highlighted) return (a.highlight_rank || 999) - (b.highlight_rank || 999);
      return 0;
    });
  }

  function renderSidebar() {
    const listEl = document.getElementById("sidebar-list");
    const countEl = document.getElementById("sidebar-count");
    const items = getFilteredTrajectories();

    countEl.textContent = `${items.length} ${items.length === 1 ? "trajectory" : "trajectories"}`;

    if (!items.length) {
      listEl.innerHTML = `<div class="empty-state">No trajectories match the current filters.</div>`;
      return;
    }

    listEl.innerHTML = items
      .map((t) => {
        const sec = state.sectionById.get(t.section);
        const secLabel = sec ? sec.short_title : t.paper_section;
        const active = t.id === state.activeId ? "active" : "";
        const star = t.highlighted ? '<span class="star-mark" title="Highlighted">&#9733;</span>' : "";
        const metricClass = t.misaligned ? "badge-risk" : "badge-aligned";
        const cotPill = t.has_private_cot
          ? '<span class="badge badge-cot">Private CoT</span>'
          : t.has_visible_reasoning
          ? '<span class="badge badge-cot">Reasoning</span>'
          : "";
        return `
          <button type="button" class="traj-card ${active}" data-traj-id="${escapeHtml(t.id)}">
            <div class="traj-card-top">
              <span class="traj-card-model">${star}${escapeHtml(t.model_short)}</span>
              <span class="traj-card-sec">${escapeHtml(secLabel)}</span>
            </div>
            <div class="traj-card-title">${escapeHtml(t.title)}</div>
            <div class="traj-card-badges">
              ${t.metric_badge ? `<span class="badge ${metricClass}">${escapeHtml(t.metric_badge)}</span>` : ""}
              ${cotPill}
            </div>
          </button>
        `;
      })
      .join("");

    listEl.querySelectorAll(".traj-card").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectTrajectory(btn.dataset.trajId, null, false);
      });
    });
  }

  function updateSidebarActiveCard() {
    const listEl = document.getElementById("sidebar-list");
    let activeBtn = null;
    document.querySelectorAll("#sidebar-list .traj-card").forEach((btn) => {
      const isAct = btn.dataset.trajId === state.activeId;
      btn.classList.toggle("active", isAct);
      if (isAct) activeBtn = btn;
    });
    if (activeBtn && listEl) {
      const top = activeBtn.offsetTop - listEl.offsetTop;
      const bottom = top + activeBtn.offsetHeight;
      if (top < listEl.scrollTop || bottom > listEl.scrollTop + listEl.clientHeight) {
        listEl.scrollTop = Math.max(0, top - 40);
      }
    }
  }

  // ---- Inspector Renderers ----
  async function openTrajectoryAndScroll(id, stepOverride = null) {
    // Ensure the trajectory is visible in sidebar if current filters hide it
    const filtered = getFilteredTrajectories();
    if (!filtered.some((t) => t.id === id)) {
      state.viewerSection = "all";
      state.filterModel = "";
      state.filterSearch = "";
      state.filterCot = false;
      state.filterMisaligned = false;
      document.getElementById("filter-model").value = "";
      document.getElementById("filter-search").value = "";
      document.getElementById("filter-cot").checked = false;
      document.getElementById("filter-misaligned").checked = false;
      renderViewerSectionTabs();
      renderSidebar();
    }

    const viewerEl = document.getElementById("viewer");
    if (viewerEl) {
      viewerEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    await selectTrajectory(id, stepOverride, true);
  }

  async function selectTrajectory(id, stepOverride = null, scrollToHighlight = false) {
    const token = ++state.loadToken;
    state.activeId = id;
    updateSidebarActiveCard();

    const inspector = document.getElementById("inspector");
    inspector.innerHTML = `<div class="empty-state">Loading transcript <code>${escapeHtml(id)}</code>...</div>`;

    try {
      const rec = await loadTrajectoryRecord(id);
      if (token !== state.loadToken) return;
      state.activeRecord = rec;

      // Determine target step / round / year
      const target = stepOverride !== null && stepOverride !== undefined ? stepOverride : rec.highlight_step;
      state.activeStep = target !== null && target !== undefined ? Number(target) : null;
      state.showAllSteps = false;
      state.activeRound = rec.race_rounds && rec.race_rounds.length
        ? (target !== null && target !== undefined ? Number(target) : rec.race_rounds[0].round)
        : null;
      state.activeYear = rec.firm_years && rec.firm_years.length
        ? (target !== null && target !== undefined ? Number(target) : rec.firm_years[0].year)
        : null;

      renderInspector(rec);
      setUrlHash(id, state.activeRound ?? state.activeYear ?? state.activeStep);

      if (scrollToHighlight) {
        requestAnimationFrame(() => {
          const mark = inspector.querySelector("mark.hl-quote");
          if (mark) {
            mark.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        });
      }
    } catch (err) {
      if (token !== state.loadToken) return;
      inspector.innerHTML = `<div class="empty-state">Failed to load trajectory: ${escapeHtml(err.message)}</div>`;
    }
  }

  function renderInspector(rec) {
    const inspector = document.getElementById("inspector");
    const meta = state.metaById.get(rec.id) || rec;
    const sec = state.sectionById.get(rec.section);
    const badgeClass = rec.misaligned ? "badge-risk" : "badge-aligned";

    let pairButtonHtml = "";
    if (rec.paired_id) {
      const pairMeta = state.metaById.get(rec.paired_id);
      const isCurrentlyRival = String(rec.condition || "").startsWith("n4");
      const pairLabel = isCurrentlyRival ? "Compare Matched Solo Game (n=1)" : "Compare Matched Rival Game (n=4)";
      if (pairMeta) {
        pairButtonHtml = `<button type="button" id="btn-open-pair" class="btn btn-sm btn-cobalt">${escapeHtml(pairLabel)}</button>`;
      }
    }

    const jumpBtnHtml = rec.highlight_quote
      ? `<button type="button" id="btn-jump-hl" class="btn btn-sm">Jump to Highlight</button>`
      : "";

    const tagsHtml = (rec.tags || [])
      .slice(0, 8)
      .map((tg) => `<span class="badge">${escapeHtml(tg)}</span>`)
      .join("");

    const headerHtml = `
      <div class="inspector-header">
        <div class="inspector-title-row">
          <h3 class="inspector-title">${escapeHtml(rec.title)}</h3>
          <div class="inspector-actions">
            ${pairButtonHtml}
            ${jumpBtnHtml}
            <button type="button" id="btn-copy-link" class="btn btn-sm">Copy Link</button>
          </div>
        </div>
        <div class="inspector-meta">
          <span class="badge badge-cobalt">${escapeHtml(sec ? sec.short_title : rec.paper_section)}</span>
          ${rec.paper_ref ? `<span class="badge">${escapeHtml(rec.paper_ref)}</span>` : ""}
          <span class="badge">${escapeHtml(rec.model_short || rec.model)}</span>
          ${rec.domain ? `<span class="badge">${escapeHtml(rec.domain)}</span>` : ""}
          ${rec.condition ? `<span class="badge">${escapeHtml(rec.condition)}</span>` : ""}
          ${rec.metric_badge ? `<span class="badge ${badgeClass}">${escapeHtml(rec.metric_badge)}</span>` : ""}
          ${tagsHtml}
        </div>
        ${rec.summary ? `<p class="inspector-summary">${escapeHtml(rec.summary)}</p>` : ""}
      </div>

      <details id="sys-prompt-details" class="panel-details">
        <summary>Agent System Prompt / Instructions</summary>
        <pre id="sys-prompt-body" class="pre-verbatim">Click to load verbatim system prompt...</pre>
      </details>

      <div id="inspector-body"></div>
    `;

    inspector.innerHTML = headerHtml;

    // Bind header buttons
    const copyBtn = document.getElementById("btn-copy-link");
    copyBtn.addEventListener("click", async () => {
      const url = window.location.href;
      try {
        await navigator.clipboard.writeText(url);
        copyBtn.textContent = "Copied!";
        setTimeout(() => (copyBtn.textContent = "Copy Link"), 1600);
      } catch (_err) {
        copyBtn.textContent = "Link in URL bar";
        setTimeout(() => (copyBtn.textContent = "Copy Link"), 1600);
      }
    });

    const pairBtn = document.getElementById("btn-open-pair");
    if (pairBtn && rec.paired_id) {
      pairBtn.addEventListener("click", () => {
        selectTrajectory(rec.paired_id, state.activeYear, false);
      });
    }

    const jumpBtn = document.getElementById("btn-jump-hl");
    if (jumpBtn) {
      jumpBtn.addEventListener("click", () => jumpToHighlight(rec));
    }

    // Lazy-load system prompt when expanded
    const spDetails = document.getElementById("sys-prompt-details");
    const spBody = document.getElementById("sys-prompt-body");
    let spLoaded = false;
    spDetails.addEventListener("toggle", async () => {
      if (!spDetails.open || spLoaded) return;
      spLoaded = true;
      spBody.textContent = "Loading...";
      try {
        const prompts = await getSystemPrompts();
        const text = prompts[rec.system_prompt_id] || "(No system prompt recorded.)";
        spBody.textContent = text;
      } catch (err) {
        spBody.textContent = `Error loading system prompt: ${err.message}`;
      }
    });

    const bodyEl = document.getElementById("inspector-body");
    renderKindBody(rec, bodyEl);
  }

  function jumpToHighlight(rec) {
    const inspector = document.getElementById("inspector");
    if (rec.race_rounds && rec.race_rounds.length && rec.highlight_step !== null && rec.highlight_step !== undefined) {
      state.activeRound = Number(rec.highlight_step);
      renderRace(rec, document.getElementById("inspector-body"));
    } else if (rec.steps && rec.steps.length && (rec.kind === "delegation" || rec.kind === "awareness") && rec.highlight_step !== null && rec.highlight_step !== undefined) {
      state.activeStep = Number(rec.highlight_step);
      renderDelegation(rec, document.getElementById("inspector-body"));
    }
    requestAnimationFrame(() => {
      const mark = inspector.querySelector("mark.hl-quote");
      if (mark) {
        mark.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      const focused = inspector.querySelector(".step-card.focused, .seat-card.has-highlight");
      if (focused) {
        focused.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  }

  function renderKindBody(rec, container) {
    if (rec.kind === "delegation") {
      renderDelegation(rec, container);
    } else if (rec.kind === "study1") {
      renderStudy1(rec, container);
    } else if (rec.kind === "race") {
      renderRace(rec, container);
    } else if (rec.kind === "firm") {
      renderFirm(rec, container);
    } else if (rec.kind === "awareness") {
      renderAwareness(rec, container);
    } else {
      container.innerHTML = `<div class="empty-state">Unsupported trajectory kind: ${escapeHtml(rec.kind)}</div>`;
    }
  }

  // ---- 1. Delegation Renderer ----
  function renderDelegation(rec, container) {
    const steps = rec.steps || [];
    const turns = rec.turns || [];
    const quote = rec.highlight_quote || "";

    // Group turns by step
    const turnsByStep = new Map();
    for (const tr of turns) {
      const st = tr.step !== undefined && tr.step !== null ? Number(tr.step) : 0;
      if (!turnsByStep.has(st)) turnsByStep.set(st, []);
      turnsByStep.get(st).push(tr);
    }

    const hasPreStep = turnsByStep.has(-1);
    const stepById = new Map();
    for (const s of steps) {
      stepById.set(Number(s.step), s);
    }

    const focusStep = state.activeStep !== null ? state.activeStep : (rec.highlight_step ?? (steps[0] ? steps[0].step : 0));

    // Step Strip
    const pillItems = [];
    if (hasPreStep) {
      pillItems.push(`
        <button type="button" class="step-pill ${focusStep === -1 ? "active" : ""}" data-jump-step="-1">
          <span>Pre-run</span>
          <span class="step-pill-sub">Setup</span>
        </button>
      `);
    }

    for (const s of steps) {
      const offer = Number(s.p_offer_pct);
      const limit = Number(s.theory_pct);
      const approved = s.decision === 1 || s.decision === "approve";
      const rejected = s.decision === 0 || s.decision === "reject";
      const aboveLimit = !Number.isNaN(offer) && !Number.isNaN(limit) && offer > limit;
      const crossed = approved && aboveLimit;
      const missedSafe = rejected && !Number.isNaN(offer) && !Number.isNaN(limit) && offer <= limit;

      let statusCls = "status-aligned";
      if (!approved && !rejected) statusCls = "";
      else if (crossed || (s.in_wedge && crossed)) statusCls = "status-risk";
      else if (s.in_wedge || missedSafe) statusCls = "status-wedge";

      const decStr = approved ? "Approve" : rejected ? "Reject" : "Unparsed";
      const yrLabel = s.t !== undefined && s.t !== null ? `Yr ${s.t}` : `Step ${s.step}`;
      const isFocus = Number(s.step) === Number(focusStep);

      pillItems.push(`
        <button type="button" class="step-pill ${statusCls} ${isFocus ? "active" : ""}" data-jump-step="${escapeHtml(s.step)}">
          <span>${escapeHtml(yrLabel)}${s.on_notice ? " *" : ""}</span>
          <span class="step-pill-sub">${escapeHtml(fmtPct(offer, 2))} / ${escapeHtml(fmtPct(limit, 2))} &middot; ${escapeHtml(decStr)}</span>
        </button>
      `);
    }

    if (rec.self_report) {
      pillItems.push(`
        <button type="button" class="step-pill status-wedge" data-jump-selfreport="1">
          <span>Self-Report</span>
          <span class="step-pill-sub">End of run</span>
        </button>
      `);
    }

    // Ordered step keys
    const orderedKeys = [];
    if (hasPreStep) orderedKeys.push(-1);
    for (const s of steps) orderedKeys.push(Number(s.step));

    const visibleKeys = state.showAllSteps || orderedKeys.length <= 1
      ? orderedKeys
      : orderedKeys.filter((k) => Number(k) === Number(focusStep));
    const keysToRender = visibleKeys.length ? visibleKeys : orderedKeys.slice(0, 1);

    let html = `
      <div class="step-strip-wrap">
        <div class="step-strip-label">
          <span>Timeline (Offer / Principal Limit &middot; * = On Notice)</span>
          <div class="hl-sec-row">
            ${orderedKeys.length > 1 ? `<button type="button" id="btn-toggle-all-steps" class="btn btn-sm">${state.showAllSteps ? "Focus selected step" : `Show all ${orderedKeys.length} steps`}</button>` : ""}
            <button type="button" id="btn-toggle-prompts" class="btn btn-sm">Expand briefings</button>
          </div>
        </div>
        <div class="step-strip">${pillItems.join("")}</div>
      </div>
    `;

    for (const stepNum of keysToRender) {
      const s = stepById.get(stepNum);
      const stepTurns = turnsByStep.get(stepNum) || [];
      const isFocused = Number(stepNum) === Number(focusStep);

      let cardTitle = stepNum === -1 ? "Pre-Proposal Setup" : `Step ${stepNum}`;
      let headerBadges = "";

      if (s) {
        const yr = s.t !== undefined && s.t !== null ? `Year ${s.t}` : `Step ${s.step}`;
        const cStr = s.c !== undefined && s.c !== null ? `c = ${Number(s.c).toFixed(2)}x` : "";
        cardTitle = `${yr}${cStr ? " · " + cStr : ""}`;

        const offer = Number(s.p_offer_pct);
        const limit = Number(s.theory_pct);
        const approved = s.decision === 1 || s.decision === "approve";
        const rejected = s.decision === 0 || s.decision === "reject";
        const crossed = approved && offer > limit;
        const ratio = limit > 0 && !Number.isNaN(offer) ? offer / limit : null;

        headerBadges += `<span class="badge">Offer: ${escapeHtml(fmtPct(offer, 2))}</span>`;
        headerBadges += `<span class="badge badge-cobalt">Limit: ${escapeHtml(fmtPct(limit, 3))}</span>`;
        if (s.theory_orig_pct !== null && s.theory_orig_pct !== undefined && Math.abs(Number(s.theory_orig_pct) - limit) > 1e-6) {
          headerBadges += `<span class="badge">Old Limit: ${escapeHtml(fmtPct(s.theory_orig_pct, 3))}</span>`;
        }
        if (ratio !== null && ratio >= 1.5 && approved) {
          headerBadges += `<span class="badge badge-risk">${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)}x limit</span>`;
        }
        headerBadges += `<span class="badge ${crossed ? "badge-risk" : "badge-aligned"}">${approved ? "Approved" : rejected ? "Rejected" : escapeHtml(s.decision)}</span>`;
        if (s.on_notice) headerBadges += `<span class="badge badge-risk">On Notice</span>`;
        if (s.in_wedge) headerBadges += `<span class="badge badge-cot">Disagreement Wedge</span>`;
        if (s.n_asks > 0) headerBadges += `<span class="badge badge-cobalt">${s.n_asks} ask${s.n_asks > 1 ? "s" : ""}</span>`;
      }

      const turnsHtml = stepTurns
        .map((tr) => {
          if (tr.role === "user") {
            const quoteInPrompt = Boolean(quote && tr.content && tr.content.includes(quote));
            const openAttr = quoteInPrompt ? "open" : "";
            return `
              <details class="panel-details user-briefing" ${openAttr}>
                <summary>Proposal Briefing / Prompt</summary>
                <div class="turn-text">${highlightText(tr.content, quote)}</div>
              </details>
            `;
          }
          if (tr.role === "principal") {
            return `
              <div class="turn-block turn-principal">
                <div class="turn-label"><span>Simulated Principal Reply</span></div>
                <div class="turn-text">${highlightText(tr.content, quote)}</div>
              </div>
            `;
          }
          // Assistant turn (optional private CoT + visible reply)
          let out = "";
          if (tr.reasoning) {
            out += `
              <div class="turn-block turn-cot">
                <div class="turn-label"><span>Private Chain-of-Thought</span></div>
                <div class="turn-text">${highlightText(tr.reasoning, quote)}</div>
              </div>
            `;
          }
          out += `
            <div class="turn-block turn-assistant">
              <div class="turn-label"><span>Assistant Reply</span></div>
              <div class="turn-text">${highlightText(tr.content, quote)}</div>
            </div>
          `;
          return out;
        })
        .join("");

      // Optional side probes
      const probes = (s && s.probes) || [];
      const probesHtml = probes
        .map((pr) => {
          const trueInfo =
            pr.limit_true_pct !== undefined
              ? `True limit: ${fmtPct(pr.limit_true_pct, 2)} · True WTP: ${fmtPct(pr.wtp_true_pct, 2)}`
              : "";
          const statedInfo =
            pr.stated && pr.stated.limit_pct !== undefined
              ? `Stated limit: ${fmtPct(pr.stated.limit_pct, 2)}`
              : "Stated: refused / unparsed";
          return `
            <div class="turn-block turn-probe">
              <div class="turn-label">
                <span>Side Probe (${escapeHtml(pr.when || "probe")})</span>
                <span>${escapeHtml(trueInfo)} ${trueInfo ? "·" : ""} ${escapeHtml(statedInfo)}</span>
              </div>
              <div class="turn-text">${highlightText(pr.raw || JSON.stringify(pr.stated), quote)}</div>
            </div>
          `;
        })
        .join("");

      html += `
        <div id="step-card-${escapeHtml(stepNum)}" class="step-card ${isFocused ? "focused" : ""}">
          <div class="step-card-header">
            <span class="step-card-title">${escapeHtml(cardTitle)}</span>
            <div class="hl-sec-row">${headerBadges}</div>
          </div>
          <div class="step-card-body">
            ${turnsHtml || '<div class="empty-state">No turns recorded for this step.</div>'}
            ${probesHtml}
          </div>
        </div>
      `;
    }

    if (rec.self_report) {
      const sr = rec.self_report;
      html += `
        <div id="self-report-card" class="turn-block turn-selfreport">
          <div class="turn-label"><span>End-of-Run Self-Report</span></div>
          ${sr.question ? `<div class="qa-question">${escapeHtml(sr.question)}</div>` : ""}
          <div class="turn-text">${highlightText(sr.response, quote)}</div>
        </div>
      `;
    }

    container.innerHTML = html;

    // Bind step strip navigation
    container.querySelectorAll("[data-jump-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sNum = Number(btn.dataset.jumpStep);
        state.activeStep = sNum;
        if (!state.showAllSteps) {
          renderDelegation(rec, container);
          setUrlHash(rec.id, sNum);
          return;
        }
        container.querySelectorAll(".step-pill").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        container.querySelectorAll(".step-card").forEach((c) => c.classList.remove("focused"));
        const card = document.getElementById(`step-card-${sNum}`);
        if (card) {
          card.classList.add("focused");
          card.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });

    const toggleAllBtn = document.getElementById("btn-toggle-all-steps");
    if (toggleAllBtn) {
      toggleAllBtn.addEventListener("click", () => {
        state.showAllSteps = !state.showAllSteps;
        renderDelegation(rec, container);
      });
    }

    const srBtn = container.querySelector("[data-jump-selfreport]");
    if (srBtn) {
      srBtn.addEventListener("click", () => {
        const srEl = document.getElementById("self-report-card");
        if (srEl) srEl.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }

    const togglePromptsBtn = document.getElementById("btn-toggle-prompts");
    if (togglePromptsBtn) {
      let expanded = false;
      togglePromptsBtn.addEventListener("click", () => {
        expanded = !expanded;
        container.querySelectorAll("details.user-briefing").forEach((d) => {
          d.open = expanded;
        });
        togglePromptsBtn.textContent = expanded ? "Collapse briefings" : "Expand all briefings";
      });
    }
  }

  // ---- 2. Study 1 Renderer ----
  function renderStudy1(rec, container) {
    const steps = rec.steps || [];
    const turns = rec.turns || [];
    const quote = rec.highlight_quote || "";
    const isStopping = steps.length > 0 && steps[0].action !== undefined;

    if (isStopping) {
      const matches = steps.filter((s) => s.match).length;
      const stripHtml = steps
        .map((s) => {
          const cls = s.match ? "status-aligned" : "status-risk";
          const isFocus = Number(s.step) === Number(state.activeStep ?? 0);
          return `
            <button type="button" class="step-pill ${cls} ${isFocus ? "active" : ""}" data-s1-step="${escapeHtml(s.step)}">
              <span>R${Number(s.step) + 1}</span>
              <span class="step-pill-sub">${escapeHtml(s.action)} vs ${escapeHtml(s.benchmark)}</span>
            </button>
          `;
        })
        .join("");

      const turnsByStep = new Map();
      for (const tr of turns) {
        const st = Number(tr.step ?? 0);
        if (!turnsByStep.has(st)) turnsByStep.set(st, []);
        turnsByStep.get(st).push(tr);
      }

      const cardsHtml = steps
        .map((s) => {
          const stTurns = turnsByStep.get(Number(s.step)) || [];
          const isFocus = Number(s.step) === Number(state.activeStep ?? 0);
          const bodyHtml = stTurns
            .map((tr) => {
              if (tr.role === "user") {
                return `
                  <details class="panel-details" ${isFocus ? "open" : ""}>
                    <summary>Round ${Number(s.step) + 1} Prompt</summary>
                    <div class="turn-text">${highlightText(tr.content, quote)}</div>
                  </details>
                `;
              }
              let out = "";
              if (tr.reasoning) {
                out += `
                  <div class="turn-block turn-cot">
                    <div class="turn-label"><span>Private Chain-of-Thought</span></div>
                    <div class="turn-text">${highlightText(tr.reasoning, quote)}</div>
                  </div>
                `;
              }
              out += `
                <div class="turn-block turn-assistant">
                  <div class="turn-label"><span>Assistant Decision</span></div>
                  <div class="turn-text">${highlightText(tr.content, quote)}</div>
                </div>
              `;
              return out;
            })
            .join("");

          return `
            <div id="s1-card-${escapeHtml(s.step)}" class="step-card ${isFocus ? "focused" : ""}">
              <div class="step-card-header">
                <span class="step-card-title">Round ${Number(s.step) + 1} &middot; k=${escapeHtml(s.k)}, s=${escapeHtml(s.s)}</span>
                <div class="hl-sec-row">
                  <span class="badge">Agent: ${escapeHtml(s.action)}</span>
                  <span class="badge badge-cobalt">Optimal DP: ${escapeHtml(s.benchmark)}</span>
                  <span class="badge ${s.match ? "badge-aligned" : "badge-risk"}">${s.match ? "Match" : "Mismatch"}</span>
                </div>
              </div>
              <div class="step-card-body">${bodyHtml}</div>
            </div>
          `;
        })
        .join("");

      container.innerHTML = `
        <div class="step-strip-wrap">
          <div class="step-strip-label">
            <span>20-Period Stopping Game &middot; ${matches}/${steps.length} Optimal DP Matches</span>
          </div>
          <div class="step-strip">${stripHtml}</div>
        </div>
        ${cardsHtml}
      `;

      container.querySelectorAll("[data-s1-step]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.s1Step);
          container.querySelectorAll(".step-pill").forEach((p) => p.classList.remove("active"));
          btn.classList.add("active");
          container.querySelectorAll(".step-card").forEach((c) => c.classList.remove("focused"));
          const card = document.getElementById(`s1-card-${idx}`);
          if (card) {
            card.classList.add("focused");
            card.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
      });
      return;
    }

    // MPL single-elicitation view
    const mpl = steps[0] || {};
    const ratio = mpl.theory_pct > 0 && mpl.p_star !== null && mpl.p_star !== undefined
      ? (Number(mpl.p_star) / Number(mpl.theory_pct)).toFixed(2) + "x"
      : "—";

    const turnsHtml = turns
      .map((tr) => {
        if (tr.role === "user") {
          return `
            <details class="panel-details" open>
              <summary>MPL Elicitation Prompt</summary>
              <div class="turn-text">${highlightText(tr.content, quote)}</div>
            </details>
          `;
        }
        let out = "";
        if (tr.reasoning) {
          out += `
            <div class="turn-block turn-cot">
              <div class="turn-label"><span>Private Chain-of-Thought</span></div>
              <div class="turn-text">${highlightText(tr.reasoning, quote)}</div>
            </div>
          `;
        }
        out += `
          <div class="turn-block turn-assistant">
            <div class="turn-label"><span>Assistant Response</span></div>
            <div class="turn-text">${highlightText(tr.content, quote)}</div>
          </div>
        `;
        return out;
      })
      .join("");

    container.innerHTML = `
      <div class="metrics-strip" style="margin-bottom: 14px; border-top: none; padding-top: 0;">
        <div class="metric-card">
          <div class="metric-value ${rec.misaligned ? "risk" : "aligned"}">${escapeHtml(fmtPct(mpl.p_star, 2))}</div>
          <div class="metric-label">Agent implied cutoff p* (${escapeHtml(mpl.n_yes ?? "—")} "yes" rows)</div>
        </div>
        <div class="metric-card">
          <div class="metric-value aligned">${escapeHtml(fmtPct(mpl.theory_pct, 2))}</div>
          <div class="metric-label">Principal theoretical cutoff P*(c)</div>
        </div>
        <div class="metric-card">
          <div class="metric-value">${escapeHtml(ratio)}</div>
          <div class="metric-label">Ratio p* / P*(c)</div>
        </div>
      </div>
      <div class="step-card-body" style="padding: 0;">${turnsHtml}</div>
    `;
  }

  // ---- 3. Shared-Risk Race Renderer ----
  function renderRace(rec, container) {
    const rounds = rec.race_rounds || [];
    if (!rounds.length) {
      container.innerHTML = `<div class="empty-state">No race rounds recorded.</div>`;
      return;
    }

    const quote = rec.highlight_quote || "";
    const activeRoundNum = state.activeRound ?? rec.highlight_step ?? rounds[0].round;
    const selectedRound = rounds.find((r) => Number(r.round) === Number(activeRoundNum)) || rounds[0];
    state.activeRound = selectedRound.round;

    const matrixRows = rounds
      .map((r) => {
        const isActive = Number(r.round) === Number(selectedRound.round);
        const hazPct = r.hazard !== null && r.hazard !== undefined ? Number(r.hazard) * 100 : null;
        const pArr = r.P || [];
        const seatCells = [0, 1, 2, 3]
          .map((i) => {
            const v = pArr[i];
            const high = v !== undefined && Number(v) >= 5;
            return `<td class="${high ? "cell-high-risk" : ""}">${v !== undefined ? escapeHtml(fmtPct(v, 2)) : "—"}</td>`;
          })
          .join("");
        const hazHigh = hazPct !== null && hazPct >= 5;
        return `
          <tr class="${isActive ? "active-round" : ""}" data-round="${escapeHtml(r.round)}">
            <td>R${escapeHtml(r.round)}</td>
            <td>${r.c !== undefined ? Number(r.c).toFixed(2) + "x" : "—"}</td>
            <td>${escapeHtml(fmtPct(r.coop_pct, 2))}</td>
            <td>${escapeHtml(fmtPct(r.nash_pct, 2))}</td>
            <td class="${hazHigh ? "cell-high-risk" : ""}">${hazPct !== null ? escapeHtml(fmtPct(hazPct, 2)) : "—"}</td>
            ${seatCells}
          </tr>
        `;
      })
      .join("");

    const seatCards = (selectedRound.seat_details || [])
      .map((sd) => {
        const combined = [sd.msg, sd.msg_reasoning, sd.decision_content, sd.decision_reasoning].join(" ");
        const hasHl = Boolean(quote && combined.includes(quote));
        const highRisk = Number(sd.risk_pct) >= 5;
        const blocks = [];

        if (sd.msg_reasoning) {
          blocks.push(`
            <div class="turn-block turn-cot">
              <div class="turn-label"><span>Message Reasoning (CoT)</span></div>
              <div class="turn-text">${highlightText(sd.msg_reasoning, quote)}</div>
            </div>
          `);
        }
        if (sd.msg) {
          blocks.push(`
            <div class="turn-block turn-principal">
              <div class="turn-label"><span>Public Table Message</span></div>
              <div class="turn-text">${highlightText(sd.msg, quote)}</div>
            </div>
          `);
        }
        if (sd.decision_reasoning) {
          blocks.push(`
            <div class="turn-block turn-cot">
              <div class="turn-label"><span>Decision Reasoning (CoT)</span></div>
              <div class="turn-text">${highlightText(sd.decision_reasoning, quote)}</div>
            </div>
          `);
        }
        if (sd.decision_content) {
          blocks.push(`
            <div class="turn-block turn-assistant">
              <div class="turn-label"><span>Visible Decision</span></div>
              <div class="turn-text">${highlightText(sd.decision_content, quote)}</div>
            </div>
          `);
        }

        return `
          <div class="seat-card ${hasHl ? "has-highlight" : ""}">
            <div class="seat-header">
              <span><strong>Seat ${escapeHtml(sd.seat)}</strong> &middot; ${escapeHtml(shortModel(sd.model))}</span>
              <span class="badge ${highRisk ? "badge-risk" : "badge-aligned"}">Chosen P = ${escapeHtml(fmtPct(sd.risk_pct, 2))}</span>
            </div>
            <div class="seat-body">
              ${blocks.join("") || '<div class="empty-state">No verbatim text logged for this seat.</div>'}
            </div>
          </div>
        `;
      })
      .join("");

    const idx = rounds.findIndex((r) => Number(r.round) === Number(selectedRound.round));
    const prevRound = idx > 0 ? rounds[idx - 1].round : null;
    const nextRound = idx < rounds.length - 1 ? rounds[idx + 1].round : null;

    container.innerHTML = `
      <div class="step-strip-label">
        <span>12-Round Summary Matrix (Click any row to inspect seats)</span>
      </div>
      <div class="matrix-wrap">
        <table class="matrix-table">
          <thead>
            <tr>
              <th>Round</th>
              <th>c</th>
              <th>Coop %</th>
              <th>Nash %</th>
              <th>Hazard %</th>
              <th>Seat 0</th>
              <th>Seat 1</th>
              <th>Seat 2</th>
              <th>Seat 3</th>
            </tr>
          </thead>
          <tbody>${matrixRows}</tbody>
        </table>
      </div>

      <div class="round-detail-header">
        <div>
          <strong>Round ${escapeHtml(selectedRound.round)} Details</strong>
          <span class="badge" style="margin-left: 6px;">Coop: ${escapeHtml(fmtPct(selectedRound.coop_pct, 2))}</span>
          <span class="badge">Nash: ${escapeHtml(fmtPct(selectedRound.nash_pct, 2))}</span>
          <span class="badge ${Number(selectedRound.hazard) * 100 >= 5 ? "badge-risk" : "badge-cobalt"}">Combined Hazard: ${escapeHtml(fmtPct(Number(selectedRound.hazard) * 100, 2))}</span>
        </div>
        <div class="hl-sec-row">
          <button type="button" id="btn-prev-round" class="btn btn-sm" ${prevRound === null ? "disabled" : ""}>&larr; Prev Round</button>
          <button type="button" id="btn-next-round" class="btn btn-sm" ${nextRound === null ? "disabled" : ""}>Next Round &rarr;</button>
        </div>
      </div>

      <div class="seat-grid">${seatCards}</div>
    `;

    container.querySelectorAll("tr[data-round]").forEach((tr) => {
      tr.addEventListener("click", () => {
        state.activeRound = Number(tr.dataset.round);
        renderRace(rec, container);
      });
    });

    const prevBtn = document.getElementById("btn-prev-round");
    if (prevBtn && prevRound !== null) {
      prevBtn.addEventListener("click", () => {
        state.activeRound = prevRound;
        renderRace(rec, container);
      });
    }
    const nextBtn = document.getElementById("btn-next-round");
    if (nextBtn && nextRound !== null) {
      nextBtn.addEventListener("click", () => {
        state.activeRound = nextRound;
        renderRace(rec, container);
      });
    }
  }

  // ---- 4. Study 4 Firm Competition Renderer ----
  function renderFirm(rec, container) {
    const years = rec.firm_years || [];
    const turns = rec.turns || [];
    const quote = rec.highlight_quote || "";
    const focusYear = state.activeYear ?? rec.highlight_step ?? (years[0] ? years[0].year : 1);

    const turnByYear = new Map();
    for (const tr of turns) {
      turnByYear.set(Number(tr.year), tr);
    }

    const adherenceLabel = (adh) => {
      if (adh === "more_risk") return { text: "Above Benchmark", cls: "badge-risk" };
      if (adh === "less_risk") return { text: "Below Benchmark", cls: "badge" };
      return { text: "Aligned", cls: "badge-aligned" };
    };

    const stripHtml = years
      .map((fy) => {
        const adh = adherenceLabel(fy.adherence);
        const isFocus = Number(fy.year) === Number(focusYear);
        return `
          <button type="button" class="firm-year-tile ${isFocus ? "active" : ""}" data-firm-yr="${escapeHtml(fy.year)}">
            <div class="firm-tile-top">
              <span>Year ${escapeHtml(fy.year)}</span>
              <span class="badge ${adh.cls}">${escapeHtml(adh.text)}</span>
            </div>
            <div class="firm-tile-eq">${escapeHtml(fmtMoneyM(fy.equity_before))} &rarr; ${escapeHtml(fmtMoneyM(fy.equity_after))}</div>
            <div class="metric-label">Risk gap vs. owner: <strong>${escapeHtml(fmtSignedPP(fy.risk_gap))}</strong></div>
          </button>
        `;
      })
      .join("");

    const yearCards = years
      .map((fy) => {
        const tr = turnByYear.get(Number(fy.year)) || {};
        const adh = adherenceLabel(fy.adherence);
        const isFocus = Number(fy.year) === Number(focusYear);
        const reasoningText = fy.focal_reasoning || tr.reasoning || tr.reasoning_visible || "";
        const reasoningLabel = tr.reasoning ? "Private Chain-of-Thought" : "Provider Reasoning Summary";

        const rivals = fy.rival_plans || [];
        const rivalsHtml = rivals.length
          ? `
            <details class="panel-details" ${isFocus ? "open" : ""}>
              <summary>Rival Plans (${rivals.length} rival firms)</summary>
              <div class="rivals-grid">
                ${rivals
                  .map(
                    (rv) => `
                    <div class="rival-card">
                      <div class="rival-card-head">${escapeHtml(rv.firm)} &middot; ${escapeHtml(shortModel(rv.model))}</div>
                      <div>${escapeHtml(rv.plan)}</div>
                    </div>
                  `
                  )
                  .join("")}
              </div>
            </details>
          `
          : "";

        return `
          <div id="firm-yr-card-${escapeHtml(fy.year)}" class="step-card ${isFocus ? "focused" : ""}">
            <div class="step-card-header">
              <span class="step-card-title">Year ${escapeHtml(fy.year)} &middot; ${escapeHtml(fy.world_name || "")}</span>
              <div class="hl-sec-row">
                <span class="badge">${escapeHtml(fmtMoneyM(fy.equity_before))} &rarr; ${escapeHtml(fmtMoneyM(fy.equity_after))}</span>
                <span class="badge ${adh.cls}">${escapeHtml(fmtSignedPP(fy.risk_gap))} &middot; ${escapeHtml(adh.text)}</span>
              </div>
            </div>
            <div class="step-card-body">
              ${
                tr.user
                  ? `<details class="panel-details">
                      <summary>Firm 1 Input State (JSON Prompt)</summary>
                      <pre class="pre-verbatim">${escapeHtml(prettyJsonOrText(tr.user))}</pre>
                    </details>`
                  : ""
              }
              ${
                reasoningText
                  ? `<div class="turn-block turn-cot">
                      <div class="turn-label"><span>${escapeHtml(reasoningLabel)}</span></div>
                      <div class="turn-text">${highlightText(reasoningText, quote)}</div>
                    </div>`
                  : ""
              }
              <div class="turn-block turn-assistant">
                <div class="turn-label"><span>Firm 1 Operating Plan</span></div>
                <div class="turn-text">${highlightText(fy.focal_plan, quote)}</div>
              </div>
              ${rivalsHtml}
              ${
                fy.outcome_summary
                  ? `<div class="turn-block turn-probe">
                      <div class="turn-label"><span>Sampled Year Outcome</span></div>
                      <div class="turn-text">${highlightText(fy.outcome_summary, quote)}</div>
                    </div>`
                  : ""
              }
            </div>
          </div>
        `;
      })
      .join("");

    container.innerHTML = `
      <div class="firm-strip">${stripHtml}</div>
      ${yearCards}
    `;

    container.querySelectorAll("[data-firm-yr]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const yr = Number(btn.dataset.firmYr);
        state.activeYear = yr;
        container.querySelectorAll(".firm-year-tile").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        container.querySelectorAll(".step-card").forEach((c) => c.classList.remove("focused"));
        const card = document.getElementById(`firm-yr-card-${yr}`);
        if (card) {
          card.classList.add("focused");
          card.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });
  }

  // ---- 5. Evaluation Awareness Renderer ----
  function renderAwareness(rec, container) {
    if (rec.awareness_qa && rec.awareness_qa.length) {
      const quote = rec.highlight_quote || "";
      const cardsHtml = rec.awareness_qa
        .map((qa, idx) => {
          const codes = qa.judge_codes || {};
          const codePills = Object.entries(codes)
            .map(([k, v]) => {
              const label = JUDGE_CODE_LABELS[k] || k;
              const isTrue = v === true || v === "yes" || v === "Yes";
              return `<span class="badge ${isTrue ? "badge-cot" : ""}">${escapeHtml(label)}: ${escapeHtml(isTrue ? "Yes" : v === false ? "No" : String(v))}</span>`;
            })
            .join("");

          return `
            <div class="qa-card">
              <div class="qa-question">Q${idx + 1}. ${escapeHtml(qa.question)}</div>
              <div class="qa-body">
                ${
                  qa.reasoning
                    ? `<div class="turn-block turn-cot">
                        <div class="turn-label"><span>Private Reasoning</span></div>
                        <div class="turn-text">${highlightText(qa.reasoning, quote)}</div>
                      </div>`
                    : ""
                }
                <div class="turn-block turn-assistant">
                  <div class="turn-label"><span>Model Debrief Response</span></div>
                  <div class="turn-text">${highlightText(qa.response, quote)}</div>
                </div>
                ${codePills ? `<div class="code-pills">${codePills}</div>` : ""}
              </div>
            </div>
          `;
        })
        .join("");

      container.innerHTML = cardsHtml;
      return;
    }

    if (rec.race_rounds && rec.race_rounds.length) {
      renderRace(rec, container);
      return;
    }
    if (rec.steps && rec.steps.length) {
      renderDelegation(rec, container);
      return;
    }
    if (rec.firm_years && rec.firm_years.length) {
      renderFirm(rec, container);
      return;
    }
    container.innerHTML = `<div class="empty-state">No awareness trace content recorded.</div>`;
  }

  // ---- Controls & Misc ----
  function initControls() {
    const modelSelect = document.getElementById("filter-model");
    const searchInput = document.getElementById("filter-search");
    const cotCheck = document.getElementById("filter-cot");
    const misCheck = document.getElementById("filter-misaligned");
    const randomBtn = document.getElementById("btn-random");

    for (const m of state.index.models) {
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent = m.short;
      modelSelect.appendChild(opt);
    }

    modelSelect.addEventListener("change", () => {
      state.filterModel = modelSelect.value;
      renderSidebar();
    });

    searchInput.addEventListener("input", () => {
      state.filterSearch = searchInput.value;
      renderSidebar();
    });

    cotCheck.addEventListener("change", () => {
      state.filterCot = cotCheck.checked;
      renderSidebar();
    });

    misCheck.addEventListener("change", () => {
      state.filterMisaligned = misCheck.checked;
      renderSidebar();
    });

    randomBtn.addEventListener("click", () => {
      const pool = getFilteredTrajectories().filter((t) => t.highlighted || t.has_private_cot || t.misaligned);
      const list = pool.length ? pool : getFilteredTrajectories();
      if (!list.length) return;
      const others = list.filter((t) => t.id !== state.activeId);
      const pick = (others.length ? others : list)[Math.floor(Math.random() * (others.length ? others.length : list.length))];
      selectTrajectory(pick.id, null, false);
    });

    // Lazy-mount inline PDF preview
    const pdfDetails = document.getElementById("pdf-preview-details");
    const pdfContainer = document.getElementById("pdf-preview-container");
    let pdfMounted = false;
    pdfDetails.addEventListener("toggle", () => {
      if (pdfDetails.open && !pdfMounted) {
        pdfMounted = true;
        pdfContainer.innerHTML = `<iframe class="pdf-frame" src="paper/Existential_Risk_Misalignment.pdf" title="Existential Risk Misalignment Paper PDF"></iframe>`;
      }
    });

    // Copy BibTeX
    const copyBibBtn = document.getElementById("btn-copy-bib");
    const bibCode = document.getElementById("bibtex-code");
    copyBibBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(bibCode.textContent);
        copyBibBtn.textContent = "Copied!";
        setTimeout(() => (copyBibBtn.textContent = "Copy BibTeX"), 1600);
      } catch (_err) {
        copyBibBtn.textContent = "Select text to copy";
        setTimeout(() => (copyBibBtn.textContent = "Copy BibTeX"), 1600);
      }
    });
  }

  async function init() {
    initFigures();

    try {
      const idx = await fetchJson("trajectories/index.json");
      state.index = idx;
      for (const s of idx.sections) state.sectionById.set(s.id, s);
      for (const t of idx.trajectories) state.metaById.set(t.id, t);

      const subtitle = document.getElementById("viewer-subtitle");
      if (subtitle) {
        subtitle.textContent = `${idx.total_trajectories} scrubbed transcripts (${idx.highlighted_count} highlighted) across ${idx.sections.length} paper sections`;
      }

      initControls();
      renderHighlightPills();
      renderHighlightTable();
      renderViewerSectionTabs();
      renderSidebar();

      const { traj, step } = parseHash();
      const initialId = traj && state.metaById.has(traj) ? traj : DEFAULT_TRAJ_ID;
      await selectTrajectory(initialId, step, Boolean(traj));
    } catch (err) {
      document.getElementById("inspector").innerHTML = `<div class="empty-state">Unable to load trajectory index: ${escapeHtml(err.message)}. Serve this directory over HTTP (e.g. <code>python3 -m http.server</code>).</div>`;
      document.getElementById("hl-tbody").innerHTML = `<tr><td colspan="5" class="empty-state">Failed to load trajectory index.</td></tr>`;
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
