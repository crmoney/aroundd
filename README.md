# aroundd

A local town hub for places and events. The first towns are Savannah, GA, Charleston, SC, and Hilton Head, SC.

## Stack

- [Vite](https://vite.dev/) + [React](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- [React Router](https://reactrouter.com/) for client-side navigation
- [Supabase](https://supabase.com/) (configured via environment variables)

## Getting started

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and fill in the Supabase and Google keys.

3. Start the development server:

   ```bash
   npm run dev
   ```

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
