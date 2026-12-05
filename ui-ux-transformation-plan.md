# Wingman UI/UX transformation plan

Living document. Inspired by the 2025 Hotfoot-family screens (download ritual, drawer, chat, tools library, create tool, create agent) — **not a replica**. Wingman is on-device Cactus; the old app was a connected assistant. That difference must show.

Last updated: 2026-08-15.

---

## 0. Decision log

| Decision | Status |
| --- | --- |
| Visual family: true-black, grey surfaces, color-as-meaning | Decided |
| Do not copy Hotfoot wordmark, rabbit, “Dora”, “Disconnected” | Decided |
| Do not mount `@assistant-ui/react-native` as inference runtime (needs cloud AI SDK) | Decided |
| Borrow assistant-ui *patterns* (thread, composer, suggestions, roles) | Decided |
| Borrow Tool UI *patterns* (receipts, option lists, banners) | Decided |
| Thinking-orbs Skia frame loop **off** while an LLM is resident (OOM / `std::bad_alloc` on send) | Decided |
| First implementation slice: tokens + drawer + chat chrome | In progress |
| Gemma 4 E2B is not the first-run default (RAM) | Proposed |

Move a row to **Decided** only when you explicitly accept it.

---

## 1. Why this work exists

### Current product (code, not mockups)

| Surface | What it is today | Why it feels unfinished |
| --- | --- | --- |
| Chat | Greeting + 64px orb + chips; assistant text with no role/time | Generic “AI demo”, not a daily driver |
| Composer | Glass pill, + / mic / send | Fine, but no model/agent context in the header |
| Drawer | New chat, Models/Tools/Settings, recents as one preview line | No title/time/delete; destinations mixed |
| Models | Gallery cards, Get / Re-download | No download *ritual*; Gemma marked like a starter |
| Tools | Create form + list on one scroll | Power-user dump; no library, no Create Agent |
| Settings | Account + cloud toggle + knobs | Ungrouped |
| Sign-in | Orb + Google/Apple | OK; should match the new chrome |

### Constraint that overrides aesthetics

Gemma 4 E2B (~2.3 GB bundle) plus Skia `createPicture` every frame plus scaled mesh caused **`std::bad_alloc`** on the Reanimated UI thread at send time. Any “futuristic” motion that allocates native frames during `cactus_complete` is a product bug, not a polish miss.

### What “inspired, not copied” means

Someone who used last year’s app should recognize:

- black canvas, round icon buttons, card stacks, role-labeled bubbles, recents with time, tools as a library, create flows as their own screens

They should **not** recognize:

- Hotfoot branding, “Connect to start typing”, disabled Download as the personality, green floppy as the only save language, Installed/Published/Archive tabs before marketplace exists

---

## 2. Product north star (UX)

**Wingman is a private instrument on this phone.**

Every screen answers one of:

1. Is there a brain on this device?
2. Who is talking (you / Wingman / a tool)?
3. What can I build (tool / agent) without leaving the phone?
4. What stays local?

Tone: calm, dense enough to be useful, never “startup gradient”. Copy is short and literal (`On-device`, `Unpacking 41%`, `No model loaded`).

---

## 3. Design principles

1. **Color is status, not decoration.** Blue = info/select. Amber = requirements/mode. Green = loaded/published. Red = destroy only.
2. **One primary action per screen.** Download, Send, Save, Publish — never two equal filled buttons.
3. **Cards are the atom.** Model facts, requirements, tool rows, recents, banners — same radius and padding.
4. **Chrome is circular.** Back, add, save, close sit in 40pt circles. Content is rectangular cards.
5. **Hierarchy by type, not glow.** 13 / 15 / 17 / 28. Secondary is grey, not smaller-and-cyan.
6. **Empty states teach the next tap**, not a manifesto.
7. **RAM-safe motion.** Opacity and 200ms fades. No Skia picture loops, no scaling 80%-width blobs, while a model is in memory.
8. **Local, not offline-broken.** Never use “Disconnected”. Use `On-device` / `Loading model` / `No model`.

---

## 4. Visual tokens

Implement as `src/constants/theme.ts` + primitives. Do not sprinkle hex in screens.

### Color

| Token | Hex / value | Use |
| --- | --- | --- |
| `bg` | `#000000` | App canvas |
| `bgRaised` | `#0A0A0A` | Drawer, sheets |
| `surface` | `#141414` | Cards, inputs, composer |
| `surfaceHover` | `#1C1C1C` | Selected row, pressed card |
| `text` | `#F5F5F5` | Titles, message body |
| `textMute` | `#8E8E93` | Meta, timestamps, placeholders |
| `line` | `rgba(255,255,255,0.08)` | Hairline |
| `info` | `#3B82F6` | Info icon, selected radio, banners |
| `infoDim` | `rgba(59,130,246,0.12)` | Info card fill |
| `warn` | `#F59E0B` | Requirements, selection mode |
| `warnDim` | `rgba(245,158,11,0.12)` | Warn card fill |
| `ok` | `#22C55E` | Loaded, published, save |
| `okDim` | `rgba(34,197,94,0.12)` | Success card / badge |
| `danger` | `#EF4444` | Delete, remove |
| `dangerDim` | `rgba(239,68,68,0.12)` | Danger button fill |

Drop the ice-cyan (`#6EE7FF`) as the brand accent. Keep a single **info blue** so the old app’s functional color language survives without looking like a cyber theme.

### Type

| Style | Size / weight | Use |
| --- | --- | --- |
| `display` | 28 / 600 | Screen titles only |
| `title` | 17 / 600 | Card titles, chat names |
| `body` | 15 / 400, line 22 | Messages, descriptions |
| `meta` | 13 / 500 | Timestamps, “2 params · date” |
| `kicker` | 11 / 600, +0.8 tracking, uppercase | Section labels (`RECENT CHATS`) |
| `mono` | 13 | Tool output, later code |

iOS: SF Pro. Android: system sans. No custom font in v1 (keeps the build light).

### Space and radius

- Screen pad: 16
- Card pad: 14–16
- Stack gap: 12
- Radius card: 16
- Radius pill / composer: 24
- Radius icon circle: 20 (40×40 hit target)
- Bottom safe inset + 12 under composer / sticky CTA

### Elevation

No drop shadows on chat (they fight OLED and cost). Depth = fill step (`bg` → `surface` → `surfaceHover`) plus optional 1px `line`. Banners may use a 1px **colored** border (`info` / `warn` / `ok` / `danger`).

---

## 5. Primitive inventory

Build these **before** restyling screens. Every later screen only composes them.

| Primitive | Responsibility |
| --- | --- |
| `IconCircle` | 40pt round chrome control |
| `SurfaceCard` | `tone?: default \| info \| warn \| ok \| danger` |
| `Banner` | Thin colored edge + icon + 1–2 lines |
| `SearchField` | Magnifier + placeholder |
| `SegmentTabs` | Equal pills + optional count badge |
| `ListRow` | 40pt leading icon, title, subtitle, meta, trailing |
| `StatusPill` | `On-device` · `Thinking` · `No model` · `Unpacking` |
| `RoleRow` | Avatar/icon + name + timestamp above bubble |
| `BottomBar` | Secondary text button + primary filled |
| `StickyCta` | Full-width primary for ritual screens |
| `ProgressEmbed` | Determinate bar + percent + stage label inside a card |
| `ThinkingPulse` | 20pt opacity pulse (Reanimated only) |
| `EmptyHint` | Title + one sentence + optional action |

**Out of v1 primitives:** Skia thinking-orbs engine, liquid glass on every surface, aurora mesh.

Glass on the composer only if it does not allocate during inference; otherwise `surface` + `line` is the composer.

---

## 6. Information architecture

### Keep

- Expo Router groups: `(auth)` · `(app)`
- Chat as home
- Hamburger drawer (no bottom tabs)
- Google/Apple gate on first open
- On-device SQLite for threads, tools, installed models

### Change

```
(app)/chat                 home thread
(app)/models               gallery + entry to setup
(app)/models/setup         NEW — download ritual (or modal)
(app)/tools                NEW behavior — library only
(app)/tools/create         NEW
(app)/agents               NEW — list (can ship thin)
(app)/agents/create        NEW
(app)/settings             grouped cards
```

Drawer destinations:

1. New chat  
2. Agents | Tools (side by side)  
3. Models (optional third row or under “On this phone”)  
4. Recents  
5. Account footer → Settings gear  

### Do not ship yet

- Installed / Published / My Published / Archive as four tabs  
- Stripe publish chrome  
- Multi-agent marketplace browse  

When marketplace lands, **add** those tabs; don’t design the library around empty tabs.

---

## 7. Screen specifications

### 7.1 Sign-in

**Job:** Account gate only. Do not explain models here.

- Black canvas, no mesh
- Wordmark **Wingman** (no animal)
- One line: “Private by default. Sign-in is just your account.”
- Google filled light, Apple outline
- After success → if no LLM loaded, **Model setup**; else Chat

### 7.2 Model setup (inspired by Download AI Model)

**Job:** Honest commitment before a multi-GB CQ zip.

Layout (scroll + sticky CTA):

1. Circular download glyph (line icon, not orb)
2. Title: “Put a brain on this phone”
3. Body: one sentence — local inference, nothing uploaded
4. **Info card:** recommended slug, size GB, RAM need, one-line why
5. **Requirements card:** Wi-Fi / storage / battery (amber). Disable CTA if a hard check fails (no network, storage < zip + 20%)
6. **Privacy card:** chats and files stay in the app sandbox
7. Sticky **Download** → in-card `ProgressEmbed` (`Fetching` then `Unpacking`) → **Continue to chat**

Rules:

- Default recommendation must be a **runnable transpiled** bundle that fits RAM — not Gemma 4 E2B as the first button
- Gemma (or any ≥2 GB + 6 GB RAM) is “Advanced” with an extra confirm
- Qwen weights-only zips must not get a checkmark (already a product bug)

### 7.3 Models gallery

**Job:** Power users swap brains after first run.

- Search later; v1: list
- `ListRow` / cards: kind pill, name, size, RAM, state (`Get` / `Ready` / `On disk, not loaded`)
- Progress only on the active row
- Remove is text-danger, not a second filled button

### 7.4 Drawer (inspired by Hotfoot sidebar)

- Header: mark + **Wingman**
- New chat: full-width `surface` row, compose icon
- Two equal: Agents, Tools
- Kicker `RECENT CHATS`
- Row: **title** (first user message, 1 line), **relative time**, snippet 1 line, trash
- Selected: `surfaceHover`, no colored border
- Footer: initials avatar, name, email, `IconCircle` gear

**Data work included in this slice:** recents need a stable title (first user line), `updatedAt`, delete conversation. Today `listConversations` only returns latest user preview.

### 7.5 Chat (inspired by thread, not Dora)

**Header**

- Menu `IconCircle`
- **Agent/model pill** (name of loaded LLM or agent) → sheet: loaded models / agents
- `StatusPill`: On-device | Thinking | No model

**Empty**

- Greeting (time-based), one mute line
- 2–3 suggestion **rows** (title + hint), not a 64px hero orb
- If no model: banner + “Download a model” → setup

**Thread**

- User: right, `surfaceHover`, `RoleRow` “You” + time
- Assistant: left, slightly darker, `RoleRow` “Wingman” + time
- Generating: `ThinkingPulse` 20pt + “Wingman is thinking…”; tokens batched ≤ 12 Hz
- Tool: Tool UI-style **receipt** (kicker Tool, name, clipped output)
- Map: existing map card, same radius as receipts

**Composer**

- Enabled iff chat model loaded
- Placeholder “Ask anything” / “Download a model to chat”
- + attach sheet (photo / camera / file)
- Send plane when text; mic when empty
- No auto-TTS after reply (RAM + surprise audio)

**No model**

- Composer disabled
- Pill tappable → setup
- Copy must never say Connect / Disconnected

### 7.6 Tools library (inspired by AI Tools)

**Job:** Browse what the model can call.

- Title **Tools**, header `+` → Create Tool
- Search
- Tabs v1: **On this phone** | **Built by you** (counts as badges)
- Optional info `Banner` (blue) when we add publish
- Cards: wrench circle, name, description, `N params · date`
- Trailing chevron (browse) or radio (select mode later)
- Select mode later: amber banner, bottom Cancel / N selected / Publish

### 7.7 Create Tool (inspired by Create Tool)

- Back circle, title, save circle (**Save** / check — avoid floppy unless it still reads clearly)
- Name
- Description + `n/1000`
- Kind chips: HTTP | Location | Template (| Script later)
- HTTP: URL, allowlist
- Parameters: list of nested cards, type chips string/number/boolean, add/remove
- Advanced (collapsed): JSON/script — hidden for default persona in goals §4

### 7.8 Agents list + Create Agent (inspired by Create Agent)

**List:** same card language as tools; empty hint “An agent is a prompt + tools.”

**Create:**

- Name
- System prompt + `n/2000`
- Associated tools `n/5` with remove
- Dashed **Add tools** → picker
- Save → local record `{ id, name, systemPrompt, toolIds[] }`
- Chat pill can select this agent (injects system prompt + tool subset)

v1 can ship Create Agent writing SQLite even if the picker is simple.

### 7.9 Settings

Groups:

1. Account (email, sign out)
2. On this phone (RAM, Cactus linked, cloud handoff **off** by default)
3. Advanced (temperature, top_p, top_k, max tokens) behind a switch
4. Backup import/export (already exists)

---

## 8. Key flows

### First launch

```
Sign-in → Model setup (if no LLM) → Chat empty
```

Never land in chat with a fake checkmark and “No LLM loaded”.

### Send message

```
Guard: model loaded?
  no → pill / banner to setup
  yes → haptic → persist user → ThinkingPulse
      → cactus_complete (token batch)
      → persist assistant → pulse off
```

OOM budget: no extra Skia, no mesh animation, no TTS, no 60fps orb.

### Download model

```
Checks (net, disk, RAM warn) → Download enabled
→ Fetch zip (byte progress)
→ Unpack (file progress, yield JS)
→ Validate config.txt + components/manifest.json + weights
→ cactus_init
→ Ready | explicit failure (not a checkmark)
```

### Build a tool then use it

```
Tools → + → Create Tool → Save
→ Chat (agent with that tool or default all tools)
→ model function-call → receipt in thread
```

---

## 9. Copy deck (examples, not final marketing)

| Place | Use |
| --- | --- |
| Model setup title | Put a brain on this phone |
| Model setup CTA | Download |
| Unpacking | Unpacking 41% |
| Chat empty | Good afternoon |
| Chat empty mute | On this phone only |
| Thinking | Wingman is thinking… |
| No model pill | No model |
| Composer disabled | Download a model to chat |
| Recents kicker | Recent chats |
| Tools empty | Tools the model can call on this phone |
| Agent empty | A prompt plus up to five tools |

Banned: Disconnected, Connect to start typing, Cloud, Magic, Brain dump, Dora, Hotfoot.

---

## 10. Technical mapping (so implementation doesn’t wander)

| UX need | Code today | Change |
| --- | --- | --- |
| Tokens | `src/constants/theme.ts` ice/cyan | Replace with §4 |
| Drawer | `side-drawer.tsx` | Layout + recents API |
| Chat | `chat.tsx` | RoleRow, pill, no hero orb, batched tokens |
| Composer | `composer.tsx` | Disable without model; keep attach/mic |
| Models | `models.tsx` + `cq-download.ts` | Setup route + progress in card |
| Tools | `tools.tsx` single file | Split list / create |
| Agents | none | SQLite table + two screens |
| Status | Skia orb attempted, then pulse | Keep pulse only |
| Mesh | `mesh-bg.tsx` | Off on chat; optional static on setup |
| Conversations | `chats.ts` preview only | Title, delete, relative time |

**Libraries**

- Keep Expo SDK 57, Reanimated, Gesture Handler
- Do **not** add `@assistant-ui/react-native` / AI SDK transport
- `thinking-orbs` may stay in package.json unused, or be removed in the tokens slice to avoid accidental Skia import
- Haptics: selection on chips, light impact on send, warning on delete

---

## 11. Phased delivery

Do not restyle Models and Tools until chat + drawer use the new tokens, or you will paint twice.

### Phase A — Foundation (do first)

- Token file + primitives (§5)
- Kill remaining ice-cyan and mesh-on-chat
- Confirm send does not `bad_alloc` with Gemma still installed (pulse only)

**Exit:** Sign-in, settings, chat, drawer all use tokens; send survives.

### Phase B — Daily driver chrome

- Drawer spec §7.4
- Recents title/time/delete
- Chat header pill + StatusPill + RoleRow + suggestion rows
- Composer disabled path when no model

**Exit:** Feels like the old family in the places you live all day.

### Phase C — Model honesty

- Setup ritual §7.2
- Gallery uses ListRow language
- Default recommended model ≠ Gemma; Gemma behind warn
- Incomplete bundles cannot show Ready

**Exit:** First-run user can download and chat without a fake checkmark.

### Phase D — Builder

- Tools library + Create Tool
- Agents list + Create Agent
- Chat pill switches agent (system prompt + tools)

**Exit:** Non-technical user can save a tool without seeing JS.

### Phase E — Marketplace chrome (later)

- Published tabs, select mode, banners, Stripe
- Only after backend exists

---

## 12. Test plan (UX + regression)

- [ ] Cold start, no model: setup, not a broken chat composer
- [ ] Download: percent + unpacking copy; kill app mid-unpack → no Ready checkmark
- [ ] Send one short prompt with current Gemma: no crash, thinking row appears, reply persists
- [ ] Drawer: new chat, switch recents, delete one
- [ ] No model: pill and disabled composer
- [ ] Create tool → appears in library → (if model supports tools) receipt in chat
- [ ] Cloud handoff remains **off**
- [ ] Sign-in still Google/Apple; no client secret in the app

---

## 13. Open questions

1. **Default first model:** smallest *transpiled* CQ bundle that fits ~6–8 GB phones. Confirm before Phase C.
2. **Save control:** check icon vs the word Save vs floppy. Prefer check + “Save” accessibility label.
3. **Agents vs Models in the header pill:** one pill that shows agent name if set, else model name.
4. **Keep Gemma installed** for you as a power user while hiding it from first-run?
5. **When to delete `thinking-orbs` dependency** (dead weight vs future idle-only orb on the empty chat with *no* model loaded)?

---

## 14. Success criteria

- Last year’s user: “same family, quieter, actually local.”
- Stranger: can download a model and send a message without reading docs.
- Engineering: send path stays under memory budget with a large CQ model resident.
- Brand: zero Hotfoot/Dora/Disconnected strings in the UI.
