# Project Rules (Multi-Branch Lead Management)

> Language: Hindi-first (technical terms in English where relevant)

## 1) Project Structure
- Monorepo layout:
  - `backend/` → Node.js API (Express)
  - `mobile-app/` → React Native (Expo)
  - `docs/` → documentation (this file)
  - `mobile-app/assets/` → images, icons, media
- Keep environment configs in `.env` files. Never commit secrets.
- Maintain `README.md` with setup & usage.

## 2) Data Usage Policy
- Mock data is NOT allowed in production or staging.
- All screens must use live API responses from `backend/`.
- Use environment-based baseURL (e.g. `EXPO_PUBLIC_API_URL`) for mobile.
- Add proper loading states, error handling, retry logic.

## 3) Design Guidelines (Modern UI)
- Visual style: clean, minimal, high contrast, plenty of white space.
- Color system:
  - Primary: to be confirmed (brand color)
  - Neutrals: grayscale for backgrounds and borders
  - Accent: used sparingly for CTAs and highlights
- Typography:
  - Headings: bold, clear hierarchy
  - Body: readable size, line-height 1.5+
- Components: cards, lists, tabs, buttons, badges must be consistent.
- Dark mode support (optional initially; plan for theme tokens).

## 4) Micro-Animations (Subtle & Purposeful)
- Use short durations (150–250ms) with ease-out/ease-in-out.
- Button interactions: ripple/scale on press.
- List transitions: fade-in + slight slide on item mount.
- Skeleton loaders for data fetch.
- Pull-to-refresh: smooth spinner with subtle elasticity.
- Modal/sheet transitions: slide + opacity.
- Avoid heavy or distracting effects; prioritize performance and clarity.

## 5) Performance & Accessibility
- Virtualize long lists; avoid unnecessary re-renders.
- Memoize expensive computations; cache where sensible.
- Ensure text contrast ratios; support larger font sizes.
- Provide meaningful accessibility labels.

## 6) API Integration & Error Handling
- Centralized API client with interceptors for auth.
- Standard response handling: `loading → success/error` states.
- Error messages must be user-friendly; log technical details only in dev.
- Implement retry with exponential backoff for transient failures.
- Offline strategy: queued actions where appropriate; graceful fallbacks.

## 7) Security
- Strict `.env` usage; do not hardcode secrets.
- Validate/sanitize all inputs on backend and mobile.
- Role-Based Access Control (RBAC) enforced on protected routes and UI.
- No sensitive data in logs.

## 8) Coding Standards
- Consistent naming (camelCase/PascalCase).
- Small, single-purpose functions; reusable components.
- Proper error handling and descriptive logs.
- Enable ESLint + Prettier in both backend and mobile.

## 9) Testing
- Mobile: Jest + React Native Testing Library for components & flows.
- Backend: Jest/Supertest for API endpoints.
- Aim for 80%+ coverage on core modules.

## 10) Collaboration & Workflow
- Branching:
  - `feat/<name>` for features
  - `fix/<name>` for bug fixes
  - `refactor/<name>` for improvements
- Commit messages: `type(scope): short message` (e.g., `feat(auth): added login API`).
- All changes via Pull Requests + code review.

## 11) Deployment
- `main` = production, `dev` = integration.
- Deploy to staging before production.
- Maintain changelog per release.

## 12) Implementation Roadmap (Next Steps)
1. Define design system tokens (colors, typography, spacing).
2. Plan micro-animations and add common motion utilities.
3. Remove mock data; wire all screens to live APIs.
4. Add ESLint + Prettier configs.
5. Set up testing baseline (mobile + backend).
6. Harden security and RBAC.

— Updated by Trae Builder