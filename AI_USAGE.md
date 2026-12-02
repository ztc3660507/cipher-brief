# AI Usage Disclosure — CipherBrief

CipherBrief was built as a solo **AI-Native** engineering project for **Build Before Q-Day: The QoreChain Developer Fest** (`Encrypted Apps` track). This file documents which AI tools were used, how they were orchestrated, what human review and verification caught, and how all cryptographic and on-chain claims were independently verified.

---

## 1. AI Tools & Models Used

| Stage | Tool / Model | Role |
| :--- | :--- | :--- |
| **Orchestration, Verification & Chain Ops** | **Google Antigravity** (agentic IDE) | End-to-end project planning, QoreChain kit/docs research, live `qorechain-diana` testnet execution, automated Playwright visual QA, and git/CI hygiene. |
| **Core Architecture & Code Generation** | **Codex (`gpt-6.2-astra`)** | TypeScript/Vite/Express architecture, client-side `@qorechain/qoreseal` / `@qorechain/qoresign` / `@qorechain/pqc` / `@qorechain/sdk` integration, adversarial probe harness, and Vitest test suite (`63/63` tests). |
| **UI Design System & Audit** | **`ui-ux-pro-max` + `impeccable`** | Design token generation, accessibility/contrast checks, and automated UI anti-pattern scanning (`0` warnings on final build). |
| **Demo Narration** | **Local `Breeze-TTS-2` (`Q8_0` Vulkan)** | Local offline English narration for the 1080p walkthrough video (`1m 37s`), synced to Playwright-captured screens. |

---

## 2. Iterative Engineering & Real Issues Caught

Rather than accepting one-shot generated code, every layer went through test-driven and visual verification loops:

1. **Official QoreChain Kit Integration (Zero Hand-Rolled Crypto)**
   - Verified against npm packages `@qorechain/sdk@0.14.0`, `@qorechain/pqc@0.2.3`, `@qorechain/qoreseal@0.1.0`, and `@qorechain/qoresign@0.2.0`.
   - Built `48` dedicated cryptographic and adversarial tests (1-byte ciphertext tampering, unauthorized recipient, forged key card signature, and rotated-out key rejection) plus `12` Diana chain tests and `3` hybrid verification tests (`63/63` passing).
2. **Live `qorechain-diana` Testnet Resilience Fix**
   - During the live testnet funding & registration workflow, a transient Diana REST `fetch failed` interrupted balance polling in `scripts/testnet-anchor.ts`.
   - Fixed by wrapping the balance poll loop in retry-safe error handling and persisting the disposable testnet-only mnemonic to a strictly `.gitignore`d `.env` file before displaying the deposit address.
   - Completed **9 live finalized transactions** on `qorechain-diana` at block `#11,143,768` (ML-DSA-87 + ML-KEM-1024 on-chain registrations for sender + 3 recipients, plus hybrid-signed anchor tx `F1E1DB2606C310401029AA8D5CA0CC40E59F252F6362B0CA0B8C063A2E93D85A` with `pqc_hybrid_verify: verified`).
3. **Human-Directed Visual Reskin & Pixel Verification**
   - The first UI iteration used a dark green and warm stone palette that failed human visual review.
   - Directed a complete reskin to **Carbon Obsidian + Cool Platinum White + Brushed Titanium Silver + Klein Sapphire**, verified across desktop (`1440px`), mobile (`390px`), and the `1280×720` cover plate with `0` `impeccable detect` issues.
4. **Audio Pronunciation QA on Demo Video**
   - Auditing each generated narration segment caught mispronunciations of hyphenated post-quantum algorithm names (`ML-KEM-1024` / `ML-DSA-87`) in scenes 2 and 5; scripts were phonetically adjusted, re-synthesized locally, and manually re-verified before final muxing.

---

## 3. Security & Verification Boundaries

- **No Secrets in Version Control**: `.env` is strictly ignored; only public `qor1...` addresses, public ML-DSA-87 / ML-KEM-1024 keys, signed `.card.json` files, sealed `.qseal.json` ciphertext, and public `qorechain-diana` transaction hashes are committed under `docs-ref/`.
- **Reproducible Verification**: Any judge can verify all claims independently with:
  ```bash
  npm ci && npm test && npm run build && npm start
  ```
- **Zero Production Vulnerabilities**: Verified via `npm audit --omit=dev`.
