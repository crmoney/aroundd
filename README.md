# Attyc

A web app for discovering and rating independent bookstores and record stores.

## Stack

- [Vite](https://vite.dev/) + [React](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- [React Router](https://reactrouter.com/) for client-side navigation
- [Supabase](https://supabase.com/) (configured via environment variables)

## Getting started

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the example environment file and fill in your Supabase credentials:

   ```bash
   cp .env.example .env
   ```

3. Start the development server:

   ```bash
   npm run dev
   ```

## TODO

- `shops.google_photo_url` is a legacy name — it now only holds our own storage URLs; rename to `cover_photo_url` later.

## Project structure

```
src/
  components/   # Shared UI components (Layout, Navigation, etc.)
  pages/        # Route-level page components
  lib/          # Utilities and clients (Supabase, env helpers)
  App.tsx       # Route definitions
  main.tsx      # App entry point
```

## Scripts

| Command         | Description              |
| --------------- | ------------------------ |
| `npm run dev`   | Start dev server         |
| `npm run build` | Type-check and build     |
| `npm run preview` | Preview production build |
| `npm run lint`  | Run oxlint               |
