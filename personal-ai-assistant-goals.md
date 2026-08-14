# Personal AI Assistant App — Goals & Requirements

Living document. Update as decisions get made — move items out of "Open Questions" once answered.

---

## 1. One-line pitch

A React Native (Expo) mobile app that runs an AI assistant entirely on-device — local LLM inference, voice, vision, documents, RAG, and tool/agent calling — with no backend server required, and a no-code builder so the user can create custom tools and agents themselves.

## 2. Core Goals

- Fully local by default: no user data leaves the device unless the user explicitly opts into a cloud fallback.
- Cross-platform from day 1: iOS and Android, single codebase.
- User can download/swap models themselves (model manager, not baked-in).
- User can build custom tools and agents via a no-code UI (not just use pre-built ones).
- Feature set: voice-to-voice conversation, document analysis, image/video analysis, RAG over personal data, tool calling, and maps/location awareness.
- Account-gated on open (Google sign-in), with a marketplace layer where creators can publish free or paid tools/agents and other users pay to use them (Stripe).



## 3. Non-Goals (for now)

- No multi-user / team accounts — each install is single-user (many users of the app, but no shared/collaborative accounts within it).
- No backend for personal usage data (chat, documents, RAG, voice) — that stays on-device always. There is a small, separate account + publishing backend (name, email, and published tools/agents only) — see the data storage model in §9. Personal device-to-device sync/nearby sharing (§6.9) stays peer-to-peer or personal-cloud-backed, not routed through this backend.
- Not aiming to support desktop/web in v1. **v1 platforms: iOS + Android only.**
- Not building our own inference engine — relying on **Cactus Compute v2** (currently **v2.0.1**). Do **not** use the archived `cactus-react-native` 1.x npm package (last: 1.13.1, engine ~v1.12).



## 4. Target User / Persona

- Built as your own daily-driver first, but the goal is a public app store release for general users — design and safety decisions should assume real strangers will use it, not just you.
- Non-technical users need to be able to download a model and use the assistant without any setup friction; the no-code tool/agent builder in particular needs to be usable without documentation.
- Assumes a modern-ish smartphone (mid-range and up); should degrade gracefully on lower-end devices rather than fully exclude them (Cactus explicitly targets low-end phones too, e.g. Pixel 6a class).



## 5. Tech Stack (current decisions)


| Layer                            | Choice                                                   | Notes                                                                                                                                                                                                         |
| -------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App framework                    | React Native + Expo                                      | Both platforms from one codebase                                                                                                                                                                              |
| Local inference engine           | **Cactus Compute v2** (pin **v2.0.1**)                   | Current engine (transpiler, CQ quants, Metal/NPU). React Native via the **official v2 C-API bindings** in the [cactus](https://github.com/cactus-compute/cactus) repo (`cactus build --apple` / `--android`), **not** `cactus-react-native@1.13.1` (archived, v1.x engine). Wrap the low-level `init` / `complete` bridge in our own JS layer. |
| Model formats                    | Cactus v2 CQ bundles (not generic GGUF)                  | `cactus download` / `cactus convert` with `--bits` (CQ4 default; also CQ2 / CQ3 / mixed). Confirm registry/HF slugs before committing UI copy.                                                                 |
| Storage                          | On-device only (SQLite / file system), encrypted at rest | For chat history, RAG index, tool/agent definitions — never leaves the device. Encryption is a v1 requirement, not optional — see §6.9                                                                        |
| Tool scripting (power-user tier) | QuickJS                                                  | Sandboxed-by-default JS engine for the opt-in scripting escape hatch in §6.7; not needed for the default no-code/declarative tier                                                                             |
| Auth                             | Google Sign-In (OAuth)                                   | Requires a Google Cloud project + OAuth client ID/secret; login required on app open (see §6.11)                                                                                                              |
| Payments                         | Stripe                                                   | Needs **Stripe Connect** (not plain Stripe), since this is a marketplace paying out to many creators, not a single-seller checkout — see §6.12                                                                |
| Backend                          | Minimal (account + publishing + payments only)           | Personal usage data (chat/docs/RAG/voice) never touches it — see §9's data storage model                                                                                                                      |




### Cactus v2 integration (decided)

- **Engine:** Cactus Compute **v2.0.1** ([release](https://github.com/cactus-compute/cactus/releases/tag/v2.0.1)). Docs: [docs.cactuscompute.com](https://docs.cactuscompute.com/) (v2.0).
- **React Native:** v2 does not ship a high-level Expo/Nitro npm SDK. Integration is the in-repo RN bridge over the C API ([v2 RN docs](https://docs.cactuscompute.com/v2.0/react-native/)): build native libs, add the bridge + Kotlin/Swift bindings, call `Cactus.init` / `Cactus.complete` (JSON messages), then wrap that in an app-owned `InferenceEngine` so UI never talks to the C API directly (§7).
- **Rejected:** `cactus-react-native@1.13.1` — easier hooks (`useCactusLM`, model download helpers) but frozen on the v1 engine; repo archived 23 Jul 2026.
- **Expo:** still requires a **development build** / prebuild (Expo Go cannot load the native Cactus libs). This is native-module work, not `react-native-nitro-modules` from the 1.x package. Expect a config plugin or `expo prebuild` custom native files so EAS can reproduce the v2 libs.
- **App-owned layer we still have to build** (v1 SDK used to give these for free): model download/progress UI, registry browsing, React hooks, typed tool-call parsing. v2 gives the engine; we own the product API.

### Important nuance to design around

Cactus itself supports **LOCAL, REMOTE, LOCAL_FIRST, REMOTE_FIRST** inference modes and has an *optional* cloud-fallback feature (for reliability on very large/complex requests). This means "no backend server" (for personal assistant data specifically) is a **product decision you must enforce**, not something the SDK forces on you — the toggle exists and needs to be explicitly locked off (or exposed as an opt-in setting) rather than assumed. The backend that now exists for accounts/publishing/payments is separate and doesn't change this — see §9's data storage model for exactly where the line sits.

## 6. Core Features



### 6.1 Model Management

- Browse/search available models (from Cactus-Compute HuggingFace repo or user-supplied source).
- Download, delete, switch active model.
- Show device compatibility / expected performance (tok/sec) before download so user doesn't download something their phone can't run well.
- Handle storage limits gracefully (models can be multiple GB).
- **Suggested starter models**: pull from Cactus v2's downloadable bundles (`cactus download` / HuggingFace Cactus-Compute), not GGUF file pickers. Prefer a small CQ4 text model for the first-launch benchmark (Qwen / Gemma-class, whatever v2 lists as a safe mobile default); STT — Parakeet-TDT or Whisper via Cactus transcribe; TTS — still confirm whether v2 RN bindings expose Kokoro/Piper or we need a separate local TTS module. Small enough to be a safe default first download for the benchmark flow below, before recommending anything bigger.
- **Memory/hardware sentinel**: read total RAM via `expo-device` (and any other device signal available) and estimate whether a given model will fit *before* the user commits to a multi-GB download — warn clearly rather than letting a download complete and fail to load. This is the static-signal half of the Device-Aware Model Recommendation flow below, worth calling out as its own guardrail since a failed multi-GB download is a much worse experience than a pre-download warning.
- **Inference runtime controls** (power-user / advanced settings, not required for basic use): context window size (`n_ctx`), temperature, top_p, top_k, repetition penalty, system prompt, and thread allocation. Should live behind an "advanced" toggle — a non-technical user (§4) shouldn't need to touch these, but a power user building a serious agent (§6.7/§6.12, especially a *published* one) likely wants control here.



#### Device-Aware Model Recommendation (resolves earlier open question)

We can't rely on the user knowing their own device's capability, and we can't hardcode a device list either (fragmentation, and new phones ship constantly). Two complementary approaches, used together:

1. **Static device signals (cheap, instant)** — on first launch, read what's freely available: total RAM, OS version, and device model identifier (via Expo's Device APIs). Bucket into rough tiers (e.g. low: ≤4GB RAM, mid: 6–8GB, high: 12GB+). This alone is enough to pre-filter which model sizes are even reasonable to offer, before any download happens.
2. **Real on-device micro-benchmark (accurate, small cost)** — the tier from step 1 picks a *small* default model to download first (fast, low-risk — the starter models above are a good fit here). Immediately after that first download, run a short fixed benchmark prompt and measure actual tok/sec on that specific device (chipset/NPU differences mean two phones with the same RAM can perform very differently — e.g. Cactus's own numbers show ~16–20 tok/sec on a Pixel 6a/iPhone 11 vs 70+ tok/sec on the latest flagships for the same quantized model). Use that measured number to recommend the next tier up or down.
3. Store the measured result locally and re-offer better/worse model recommendations if the user later tries a different model size manually (self-correcting over time, not a one-shot guess).
4. Always let the user override the recommendation and pick any model manually — the tiering is a helpful default, not a lock.
5. Re-run the benchmark if the app detects a very different context (e.g. after a device restore/migration, or if performance seems to have degraded — thermal throttling, low battery mode, etc. can also skew a single benchmark run, so consider averaging a couple of samples rather than trusting one).

This means the "which model for which device" question isn't answered once in this doc with a fixed list — it's answered by the app, per-device, at runtime.

### 6.2 Voice-to-Voice Agent

- Speech-to-text → LLM → text-to-speech, fully local.
- **Pipeline (decided): Cactus STT → Cactus LLM → Cactus TTS.** Ears and mouth are both Cactus. `expo-audio` only records the mic and plays PCM that Cactus TTS returns — do **not** use `expo-speech` / OS voices. Stream tokens from the LLM into Cactus TTS as they arrive so speech starts before the full reply is done.
- **Interaction mode (decided): wake-word + push-to-talk for v1.** Always-on/continuous listening is deferred to a later phase — it has bigger battery, privacy, and false-trigger tradeoffs that deserve their own design pass once the core assistant is working.
  - Push-to-talk: simplest, lowest battery cost, no false triggers — good baseline/fallback input mode.
  - Wake-word: needs a lightweight always-listening wake-word detector running locally (distinct from the main LLM — typically a small dedicated model, not the conversational model itself) plus a clear on/off toggle and mic-indicator so the user always knows when it's actively listening for the wake word vs fully off.
  - Latency target and interruption/barge-in handling (can the user interrupt mid-response?) still need to be defined for both modes — the streaming pipeline above helps latency but barge-in is still a separate, unresolved UX question.
- Needs a visible mic/listening state in the UI at all times — important for user trust once wake-word is live, especially given this is now a public-release app (see §4). Use the `listening` state from §6.10's orb animation system for this.



### 6.3 Document Analysis

- Ingest PDFs, docs, text files from device storage.
- Chunking + parsing strategy for RAG (see 6.5).
- Define max doc size / page count that's realistic on-device.



### 6.4 Image & Video Analysis

- Vision-language model support (Cactus mentions e.g. `lfm2-vl-450m`).
- Video likely means frame-sampling + per-frame vision inference, not true video understanding — needs explicit scoping (still images, live camera, or video files?).



### 6.5 RAG (Retrieval-Augmented Generation)

- Local embedding generation (Cactus v2 C API exposes embeddings — wrap in our `InferenceEngine`; do not assume the 1.x `embed()` helper).
- Local vector store — need to pick one (SQLite + vector extension, or a pure-JS/on-device vector index).
- Define what gets indexed automatically vs manually (contacts, notes, downloaded docs, chat history, etc.).



### 6.6 Tool Calling / Agents

- LLM decides when to call a tool, tool executes locally (or hits an API if the tool itself needs network — separate from "backend server for the app").
- Tool-choice filtering for large tool lists: v1 had `ToolFilterService`; with v2 we implement filtering in the app (or use whatever the v2 C API documents) so the model isn't overwhelmed by tool-choice context.
- Need an agent execution loop: plan → call tool(s) → observe result → respond, with a cap on steps/loops to avoid runaway agents.
- **MCP (Model Context Protocol) connectivity**: in addition to tools built via the no-code builder (§6.7), the app should let users connect to external MCP servers (e.g. Gmail, Google Drive, Slack, Asana-style connectors) as a ready-made source of tools, rather than requiring everything to be hand-built. Design notes:
  - This is a second tool *source*, distinct from no-code tools, not a replacement — the agent's available tool set is the union of "no-code tools the user built" + "tools exposed by connected MCP servers."
  - Connecting an MCP server is inherently a network dependency (and typically requires the user to authenticate with that external service) — same "tool-level exception to offline-first" logic as §9's data model, needs the same visible network-required/auth-required treatment in the UI.
  - MCP tool calls carry real permission weight (an MCP server can expose access to real email, files, etc.) — apply the same plain-language permission disclosure used for no-code tools (§6.7) before a connection is used, not just at install time.
  - Worth deciding later whether MCP connections count as "published/shared" in any way (§6.9) — likely not; a user's own MCP connections are personal/private by default, separate from the publishing flow.
  - **Verified against Cactus's own materials**: Cactus does advertise "MCP tool-calls" as a feature, but the public descriptions found frame it around a set of preconfigured task templates (e.g. set a reminder, search the gallery, reply to a message) rather than clearly documenting a full MCP *client* that can connect to arbitrary third-party MCP servers (Gmail/Slack/etc. the way Claude or other MCP hosts do). This is genuinely ambiguous from what's publicly available — it may mean Cactus only ships a handful of built-in device-level tools using MCP-style conventions, not general external-server connectivity. **Don't build the external-MCP-server design above assuming it's a given** — confirm directly against Cactus's current SDK docs/changelog (or ask in their Discord) whether arbitrary external MCP server connections are actually supported before committing engineering time to it; if not, this feature may need to be built independently of Cactus (a standard MCP client library) rather than relying on Cactus's built-in handling.



### 6.7 No-Code Tool/Agent Builder

This is the most novel and highest-risk part of the app — needs its own deep design pass. Rough shape:

- Define a tool: name, description (what the LLM sees to decide when to use it), inputs/parameters, and an action (e.g. "call this URL," "read this device data," "run this template").
- Define an agent: a system prompt/persona + a selected set of tools + maybe a trigger (manual, scheduled, on-device-event).
- Needs a safe execution sandbox — no-code doesn't mean no-risk; a badly configured tool could still make unwanted network calls, access unwanted device data, or loop.



#### Sandboxing approach (decided: hybrid, no-code default + optional JS escape hatch)

**Default tier — declarative, no arbitrary code.** This is the primary path every no-code user goes through, and sidesteps the sandboxing problem almost entirely rather than solving a harder version of it:

- A tool definition is data (JSON-shaped), not code: an action *type* from a small, fixed, vetted list (e.g. "HTTP request to a domain," "read this specific device data field via a permission-gated bridge," "format this template string"), plus its parameters.
- Any conditional/branching logic the no-code builder needs stays within a restricted expression format (e.g. JSONLogic-style rules), not a general-purpose scripting language — powerful enough for "if X then Y" style tool logic, but with no way to express arbitrary computation, loops without bounds, or direct system access.
- Every action type carries its own permission scope (network domain allow-list per tool, specific device-data category, etc.), shown to the user in plain language when they create or install a tool — same mental model as app permission prompts.
- This also makes tool sharing (§6.9) much safer by construction: a shared tool is just inspectable JSON, so "review before running" is actually meaningful — you can literally show the user what a shared tool does, since there's no code to hide behavior in.

**Power-user tier — opt-in JavaScript via QuickJS (adopted from Cursor's plan).** For tools the declarative layer genuinely can't express, offer a JS scripting mode using **QuickJS** as the execution engine — a small, embeddable JS interpreter that's a good fit here specifically because it's naturally sandboxed by default: a QuickJS instance has no filesystem, network, or native-module access unless the host app explicitly bridges specific functions in. Design implications:

- Bridge in only a narrow, explicit set of host functions (e.g. a `fetch`-like call restricted to the tool's declared domain allow-list, a `readDeviceData` call scoped to what the user approved) — the same permission model as the declarative tier, just reachable from script instead of from a dropdown.
- A JS-based tool should carry a clear "custom code" label distinct from declarative tools, since it can't be shown to a non-technical user as inspectable-at-a-glance the way JSON can — this matters most for the sharing/publishing flow (§6.9, §6.12), where a JS tool needs a stronger review/trust signal before a stranger installs and pays for it.
- Treat this as a genuinely separate, later build phase from the declarative tier (which should ship first and cover the large majority of tools) — QuickJS integration, the bridging layer, and the extra review UX are real scope, not a small add-on.



### 6.8 Maps / Location

- **Decided: in-chat map view.** Rather than pure text answers, the assistant renders an actual map inline in the conversation whenever the response is map-representable — navigation/directions, "restaurants near me"-style queries, or a location mentioned in a document/message.
- Needs a "maps" tool the agent can call (see §6.6) that returns structured location data (coordinates, points of interest, route), which the chat UI then renders as a map component — same shape as any other tool-call-to-rich-UI pattern, not a special case.
- Design questions to resolve: which map data source/tiles are used fully offline vs need a live connection. Per §9's offline-first decision, this is now settled in principle — live traffic/routing data is treated as a normal tool-level network dependency (allowed, since it's inherent to what that tool does, not a backend we run), same as any other tool that needs internet. Still open: how much interactivity the in-chat map needs (static image vs pannable/zoomable vs tappable pins that feed back into the conversation), and how it visibly signals "this needs a connection" when offline.



### 6.9 Sync, Local Encryption & Backup/Export

- **Local storage encryption (from Cursor's plan, adopted as a v1 requirement, not optional)**: the on-device SQLite database (chat history, RAG index, tool/agent definitions) should be encrypted at rest. Given §6.11/§6.12 now put real accounts and purchases in this app, treating local encryption as a baseline rather than a "nice to have" is the right call — worth confirming the specific mechanism (SQLCipher or platform-level encrypted storage) during the early technical spike alongside the other native-module decisions in §11.
- **Manual export/import (from Cursor's plan)**: a straightforward "export my data" / "import a backup" flow — agents, tools, and conversation history as a portable file the user controls directly, independent of any cloud account. This is the simplest, lowest-scope version of data portability, and can ship well before the fancier options below.
- **Personal backup/sync**: user's own chat history, RAG index, and tool/agent configs optionally back up across their own devices — likely via a personal cloud the user already has (iCloud, Google Drive) rather than a backend we run, keeping the "no server" principle intact. This is a heavier lift than manual export/import above and can come later.
- **Nearby/peer sharing**: sharing a specific thing (a custom tool, an agent config, a document, a RAG index) directly with another nearby user or device — think AirDrop/Nearby Share-style, device-to-device, no server in the loop.
- **Publishing (distinct from the above)**: when a user chooses to publish a tool/agent so *any* user can discover/install it (not just someone nearby), that goes through the small account + publishing backend described in §9's data storage model — it's the one deliberate exception where something leaves the device to a server we run, and it's opt-in per-tool, not automatic.
- Open design questions to resolve here: what exactly is shareable (just configs, or also model weights — the latter is large and likely just re-downloaded instead), whether sharing a tool/agent needs a trust/review step before the recipient runs it (since a shared tool is executable configuration, not just data), and whether cloud backup (as opposed to manual export) is automatic or manual/opt-in.
- Manual export/import is small enough to be near-term scope; cloud sync, nearby sharing, and publishing meaningfully increase scope beyond that — worth treating those three as their own phase after core chat + no-code builder are working, not a v1 blocker.



### 6.10 Agent Status Animations (loading, listening, thinking states)

Use the **[thinking-orbs](https://github.com/Jakubantalik/thinking-orbs)** library (MIT-licensed, `npm install thinking-orbs`) as the visual language for "what is the agent doing right now" — dotted orb animations, six distinct states, monochrome and auto light/dark. Map product moments to its states rather than inventing new visuals per screen:

- `working` (particles on tilted orbits) → general agent processing / model generating.
- `searching` → RAG retrieval or a web/lookup-style tool call in progress.
- `solving` (bands scramble → click back solved) → multi-step tool-calling / agent reasoning loop (§6.6).
- `listening` (waveform rolling through rings) → voice input capture, i.e. the mic-is-active indicator called for in §6.2 — this is a direct, ready-made fit for that requirement.
- `composing` (undulating multi-band sash) → streaming/generating the final response.
- `shaping` (dotted outline morphing circle→triangle→square) → good fit for model loading/switching (§6.1) or first-launch setup, where something is being "assembled."
- Two sizes ship out of the box — 64px for chat-avatar scale (main assistant status), 20px for inline/small contexts (e.g. a status next to an individual tool call in a multi-step agent trace).
- Already handles accessibility and low-end-device performance well: respects `prefers-reduced-motion` (static frame instead of animating), pauses offscreen/backgrounded automatically, and renders on plain 2D canvas (no WebGL/filters) — cheap to run, which matters given §6.1's low-end-device support goal.

**Compatibility flag, needs validation early:** this library is built for the web (React DOM, `<canvas>` element, theme detection via `MutationObserver`/`prefers-color-scheme`). It is **not** a React Native package as published — React Native has no DOM `<canvas>` element by default. Before committing to it as *the* animation system, validate one of:

1. Using it inside a WebView (simplest, but adds WebView overhead per instance — likely fine for one status indicator, less fine if many appear at once in a busy agent trace).
2. Porting/reimplementing the same six states natively (e.g. with `react-native-skia`, which does provide a canvas-like 2D drawing API in RN) — more work, but native performance and no WebView bridge cost.
3. Checking whether a React Native build/fork already exists before building either of the above from scratch.

This should be a small early spike (alongside the Cactus dev-client prototype in §11), since it affects whether this is a drop-in dependency or a small porting project.

### 6.11 Authentication & Onboarding

- **Decided: login/signup gate on app open**, via Google Sign-In (OAuth). Requires setting up a Google Cloud project and OAuth client ID/secret, plus the RN Google Sign-In SDK (native module — same Expo **dev-client** requirement as Cactus v2 in §5).
- This account is the same account referenced throughout §9's data storage model and §6.9's publishing flow — one identity, used for both "who published this tool" and "who's paying for that tool."
- Design questions to resolve:
  - Google-only, or Google plus other providers (Apple Sign-In is worth calling out specifically — Apple requires offering Sign in with Apple if you offer any other third-party login on iOS, so this isn't just a nice-to-have if Google is the sole option)
  - Is login a hard gate before any use of the app (including a fully local model with no marketplace interaction), or can someone use the assistant offline/anonymously and only hit the login wall when they try to publish or purchase? A hard gate on first open is simpler to build but adds friction for someone who just wants a private local assistant and never touches the marketplace — worth being deliberate about which one this is, since it cuts against the "privacy-first, local-first" pitch in §1 if login is mandatory even for pure offline use.
  - What happens to a signed-in user's on-device data if they sign out or delete their account — since that data was never on the backend to begin with, "delete my account" only needs to delete the account record + purchase history, not their chat/RAG data, which is worth stating clearly in the privacy flow so it's not confusing.



### 6.12 Marketplace & Monetization

- **Decided: creators can publish tools/agents as free or paid; other users pay (via Stripe) to use them.**
- This extends the "Publishing" mechanism in §6.9 — publishing now has a price attached (free or a set amount), not just visibility.
- **Needs Stripe Connect, not plain Stripe.** Plain Stripe is for a single seller (you) charging customers. This is a marketplace: many creators, each getting paid out for their own sales, with the app presumably taking a platform cut. Stripe Connect is built for exactly this (Standard vs Express vs Custom account types trade off creator control vs how much of the onboarding/compliance burden the platform takes on — worth a dedicated look before picking one).
- **Platform commission %**: not yet decided — needs a number (e.g. "app takes 15-20%, creator gets the rest") before this can be built, since it affects the Stripe Connect account type and the payout logic.
- **Critical compliance flag — app store payment rules.** Selling access to digital tools/agents *used within the app* is squarely what Apple and Google's in-app purchase rules are designed to cover, and this needs real attention before building the payment flow, not after:
  - As of a 2025 US court ruling, Apple now allows linking out to external payment methods (like Stripe) for digital goods on the US storefront specifically — but Apple's own in-app purchase system is still the default requirement, external links need specific disclosures, and a commission may still apply even on external payments in the US. Google has made a similar allowance for US-based digital goods purchases via third-party processors.
  - Outside the US (and depending on how EU/UK rules are still evolving), traditional rules are more likely to still require the platform's own IAP system for digital goods, not Stripe directly.
  - Practical implication: a global Stripe-only checkout for paid tools/agents may not be store-compliant everywhere, and rules are actively shifting (these changes are recent as of this doc). This needs a dedicated legal/compliance pass — probably Apple/Google's current IAP + external-payment guidelines reviewed directly — before committing to "Stripe everywhere" as the checkout, rather than assuming what's true in one region holds globally.
- **Other design questions to resolve**: refund/dispute policy for paid tools (who's responsible if a paid tool doesn't work — the creator, or does the platform mediate?), whether a purchased tool is a one-time purchase or can be priced as a subscription, and how a shared/nearby tool (§6.9's peer-to-peer path) interacts with a paid one — presumably paid tools can only be distributed through the publish/purchase flow, not given away via nearby-share, or the payment model breaks.



## 7. Architecture Notes

- App should treat "local LLM" as a swappable interface — even though Cactus is the current choice, don't hardwire assumptions so deeply that switching engines later is impossible.
- Tool execution and model inference should probably run in separate concerns/modules so agent logic doesn't become tangled with UI.
- Consider a lightweight local "event bus" for tool results → agent loop → chat UI, rather than tightly coupling everything to one screen's state.



## 8. Tradeoffs to Decide On

- **On-device performance vs model quality**: bigger/smarter models = slower, more RAM, more battery. Smaller models are fast but weaker at tool-calling/reasoning. Likely need multiple model tiers presented to the user rather than picking one.
- **Always-local vs optional cloud fallback**: pure local is the promise, but for big documents/long RAG contexts or weak devices, a fallback would meaningfully improve UX. Needs to be an explicit, visible user choice, not silent.
- **No-code builder power vs safety**: more powerful builder = more ways for the user (or a shared/imported tool config) to accidentally create something harmful or broken. Some guardrails will cost flexibility.
- **On-device vector DB simplicity vs RAG quality**: a simple solution is easy to ship but may retrieve poorly at scale; a better one adds complexity and possibly native deps that complicate Expo (see below).
- **Expo managed workflow vs bare/dev-client**: Decided — a development build is required from the start (Expo Go cannot load Cactus **v2** native libs / RN C-API bindings). Every teammate/test device needs the dev client installed, and CI/build setup (EAS Build or local prebuild, including `cactus build --apple` / `--android`) should be established early rather than as an afterthought. This is **not** the archived 1.x `react-native-nitro-modules` package path.
- **Stripe (external payment) vs Apple/Google in-app purchase for paid tools**: Stripe/Stripe Connect is the natural fit for a multi-creator marketplace with payouts (IAP systems aren't built for paying out third-party creators at all), but digital goods consumed inside the app are exactly what Apple/Google's IAP rules traditionally require, and current exceptions (external payment links) are US-specific, recent, and still carry a commission in some cases. This is a real risk of app store rejection or forced rework if not resolved before building the payment flow — see the flag in §6.12 and the open questions below.
- **Mandatory login vs the "local-first/private" pitch**: gating the entire app behind login (§6.11) is simpler to build and matches "one identity for marketplace + publishing," but it sits in tension with §1's pitch of a private, local-first assistant — someone who never touches the marketplace still has to create an account to use a fully offline feature. Worth deciding deliberately rather than defaulting to "gate everything" for convenience.



## 9. Open Questions

- [x] ~~Is this ever meant to ship to app stores / other users, or personal-only indefinitely?~~ **Decided: yes — ship to app stores, live for everyone.** This raises the bar on the no-code builder's safety/sandboxing (see §6.7 and Tradeoffs), plus needs proper onboarding, model-download UX for non-technical users, and app store review considerations (privacy nutrition labels, permissions justification for mic/camera/location, model licensing for redistribution).
- [x] ~~Should there be any optional sync between the user's own devices?~~ **Decided: yes.** Scope now includes more than device-to-device backup — also nearby/peer sharing (e.g. sharing a custom tool/agent config, or a document/RAG index, with another nearby user or device directly). See new §6.9 below; also update §3 Non-Goals, which previously ruled this out.
- [x] ~~Which exact model(s)/sizes are the default recommendation for weak vs strong devices?~~ **Approach decided — see §6.1 "Device-Aware Model Recommendation" below.** Short version: don't ask the user to know their own hardware; detect it and/or benchmark it, then recommend.
- [x] ~~Voice: wake-word, push-to-talk, or always-on listening?~~ **Decided: wake-word + push-to-talk for v1; always-on listening deferred to a later phase.** See §6.2, updated.
- [x] ~~Maps: information/tool-calling only, or an in-app map view?~~ **Decided: in-chat map view.** When the user asks for navigation or anything map-representable (nearby places, directions, a location someone mentioned), the assistant renders an actual map inline in the chat, not just a text answer. See §6.8, updated.
- [x] ~~What's the actual sandboxing mechanism for no-code tools?~~ **Decided: hybrid — see §6.7, updated.** Declarative (JSON-shaped, no code) is the default/primary tier for v1; an opt-in JavaScript tier using QuickJS (naturally sandboxed, no default host access) is the power-user escape hatch, planned as a later phase, not v1.
- [x] ~~Confirm whether Expo Go can be used at all with Cactus's native module, or if this requires an Expo dev client/EAS build from the start.~~ **Decided: development build required from the start — Expo Go will not work.** Update tooling/workflow accordingly (EAS Build or local prebuild, dev client on every test device, no reliance on the Expo Go app at any point).
- [x] ~~Cactus v1 npm SDK (`cactus-react-native` 1.13.1) vs Cactus v2 engine + official RN C-API bindings?~~ **Decided: Cactus Compute v2.0.1.** See §5 "Cactus v2 integration." The 1.x package is archived and stays on the v1 engine — do not install it.
- [x] ~~Data retention/privacy: does anything need to be exportable/deletable in bulk?~~ **Decided — see data model below.** No personal usage data (chat history, RAG index, documents) is ever stored off-device — nothing to export/delete on our side because we never have it. The one place data *is* stored outside the device: user's name, email, and any tools/agents they build and publish (see below) — that does need standard account data export/deletion handling.



#### Data storage model (clarifies the "no backend" principle)

"No backend server" applies to the assistant itself — all personal usage data (conversations, documents, RAG index, voice) stays on-device, always, with no exceptions. There is, however, an **account + publishing + payments backend**, separate and distinct from that, which stores:

- **Account identity**: name, email, Google OAuth identifier (from §6.11's login).
- **Published tools/agents**: the no-code tool/agent definitions a user chooses to publish/share publicly (see §6.9), including price if paid (§6.12) — this is inherently server-side, since "publish so others can find/install it" requires somewhere for it to live.
- **Payments/marketplace records**: Stripe customer ID and (for creators) Stripe Connect account ID, purchase/transaction history, payout records. Note we should never store raw card data ourselves — Stripe handles that (PCI scope stays with Stripe), we just store references/IDs and transaction metadata.
- This backend never sees chat history, documents, RAG content, voice data, or anything from the user's actual assistant usage — only account identity, whatever the user explicitly publishes, and payment records tied to marketplace activity.
- Standard account-data obligations apply here regardless of scale: the user should be able to see, export, and delete their account data — this is normal for any account system and also expected by app store privacy requirements (already flagged in §9's ship-to-store decision). Note transaction/payout records likely can't be fully deleted on request even if the account is closed, due to standard financial record-keeping/tax obligations — this is a real constraint on "delete everything," not an oversight.
- Worth being precise in privacy copy/app store disclosures about this split — "fully local AI" claims need to clearly carve out that account/publishing/payments is the one exception, so it doesn't read as misleading now that login is mandatory (§6.11) rather than opt-in.

- [x] ~~Offline-first assumed — does the app need to work with zero internet ever?~~ **Decided: yes, fully offline for the core assistant** — model download is a one-time thing, not a recurring dependency, and chat/voice/document/image/RAG all work with zero connectivity after that. **Exception: individual tools can require internet**, since a user-defined tool might call an external API, fetch live data, or (per §6.8) pull live map/routing data — that's inherent to what a tool *is*, not a violation of "no backend server" (there's still no backend *we* run). This needs to be visible in the UI: a tool that requires network should say so, and should fail gracefully (clear error, not a silent hang) when the device is offline, rather than the app pretending everything works with no connection.
- [ ] Is login truly a hard gate on first open even for someone who'll only ever use the app fully offline/locally, or does it only kick in when the user touches the marketplace (publish/purchase)? Affects onboarding friction and how strongly the "local-first" pitch holds up. (§6.11)
- [ ] Login providers: Google only, or also Apple Sign-In (may be an App Store requirement, not just a preference, if Google is offered) and/or email/password as a fallback. (§6.11)
- [ ] Platform commission % on paid tool/agent sales, and which Stripe Connect account type (Standard/Express/Custom) fits — these two decisions are linked. (§6.12)
- [ ] Compliance strategy for Apple/Google's in-app purchase vs external-payment (Stripe) rules — these differ by region and are actively changing; needs a dedicated pass against current guidelines before the payment flow is built, not assumed from this doc. (§6.12)
- [ ] Refund/dispute policy and responsibility split between creator and platform for paid tools that don't work as described. (§6.12)



## 10. Success Criteria (draft — revisit)

- Assistant responds with acceptable latency on a mid-range device with no internet connection.
- A non-technical, first-time stranger (not you, not someone briefed on the app) can create a working custom tool via the no-code builder without documentation.
- Voice, document, and image flows all work fully offline after initial model download.
- App passes iOS/Android store review on first or second submission (permissions, privacy disclosures, no rejected content policies from user-generated tools/agents).



## 11. Next Steps

1. Answer any remaining Open Questions above (data retention/privacy, offline-first guarantees).
2. Prototype the thinnest possible slice first: Expo **dev-client** + **Cactus v2.0.1** native libs (`cactus build --apple` / `--android`) + official RN C-API bridge + one local CQ model + basic chat (`init` / `complete`). Validate iOS **and** Android native builds before designing everything else on top. Do not spike on `cactus-react-native@1.13.1`.
3. Alongside that spike, resolve §6.10's React Native compatibility question for thinking-orbs (WebView vs. native port vs. existing RN fork) before UI work leans on it.
4. Scope MCP connectivity (§6.6) as its own small spec once core tool-calling works — which connectors to support first, and how the permission-disclosure UI for an MCP connection should look next to the no-code tool permission UI (§6.7) so the two feel consistent to the user.
5. Before writing any payment code, do a dedicated pass on Apple's and Google's *current* in-app purchase / external payment guidelines for your target regions (§6.12, §8) — this determines whether "Stripe Connect for everyone" is viable as-is or needs a region-aware split (e.g. platform IAP in some regions, Stripe elsewhere). This is a compliance risk, not just an implementation detail, so it should land before the marketplace is built, not after.
6. Design the no-code tool/agent builder as its own mini-spec once the core chat loop works — it's the riskiest, least-precedented part.

## 12. Package changelog

Log **every** npm add or remove here. Only Expo-official or well-known companions (Shopify, Google, Stripe, Apple). Do not add `cactus-react-native` or `expo-speech`.

| Date | Action | Package | Why | Trust |
| --- | --- | --- | --- | --- |
| 2026-08-15 | (baseline) | expo, expo-router, react-native, etc. | Existing Expo 57 template | Expo official |
| 2026-08-15 | add | expo-dev-client | Custom native binary (no Expo Go) | Expo official |
| 2026-08-15 | add | expo-sqlite (SQLCipher + sqlite-vec plugin) | Encrypted chat/RAG cabinet | Expo official |
| 2026-08-15 | add | expo-secure-store | SQLCipher key + session | Expo official |
| 2026-08-15 | add | expo-file-system | Model files, backups | Expo official |
| 2026-08-15 | add | expo-crypto | Random DB key | Expo official |
| 2026-08-15 | add | expo-document-picker | Document ingest | Expo official |
| 2026-08-15 | add | expo-image-picker | Vision images | Expo official |
| 2026-08-15 | add | expo-audio | Mic PCM in, Cactus TTS PCM out | Expo official |
| 2026-08-15 | add | expo-network | Offline tool errors | Expo official |
| 2026-08-15 | add | expo-location | Maps tool | Expo official |
| 2026-08-15 | add | expo-apple-authentication | Required if Google login on iOS | Expo official |
| 2026-08-15 | add | expo-sharing | Export backup | Expo official |
| 2026-08-15 | add | @shopify/react-native-skia | Status orbs (native, not thinking-orbs) | Shopify |
| 2026-08-15 | add | react-native-maps | In-chat map | Official RN maps |
| 2026-08-15 | add | @react-native-google-signin/google-signin | Google Sign-In | Google / community standard |
| 2026-08-15 | skip | expo-speech | Mouth is Cactus TTS only | — |
| 2026-08-15 | skip | cactus-react-native | Archived v1 SDK | — |
| 2026-08-15 | skip | @stripe/stripe-react-native | Wait for docs/STORE_PAYMENTS.md | Stripe |

