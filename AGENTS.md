## Project rules
- Admin access is the hidden `/uprava-7f9k2m8x4q` route gated by `user_roles` + `has_role`. No 2FA (owner's decision).
- Database schema: `database/setup.sql`.
- Service catalog source of truth is `src/data/catalog.ts`, mirrored into `categories`/`services`.
- Public provider matching lives in `src/lib/provider-search.ts` and `src/lib/search-text.ts`.
