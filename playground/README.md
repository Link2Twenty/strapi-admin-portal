# Playground

A small Strapi application to try `strapi-admin-portal` in, and to run its browser tests against. It isn't part of the published package.

## Setup

You need Node.js 22 or later. Install the dependencies of the library and of the playground, from the root of the repository:

```bash
npm ci
npm ci --prefix playground
```

## Trying the library

```bash
npm run playground
```

This builds the library, installs it in the playground the way a user gets it from npm, and starts Strapi on <http://localhost:1337/admin>. Run it again after changing the library.

The database is filled the first time it starts, with two articles and these users. Their password is `Playground1`.

| User                 | Role        |
| -------------------- | ----------- |
| `admin@example.com`  | Super Admin |
| `author@example.com` | Author      |

The injections are registered in [src/admin/app.tsx](src/admin/app.tsx). To start over with an empty database, remove `playground/.tmp`.

## Browser tests

The tests use Playwright, which needs a browser and some system libraries. Install them once, which asks for your password on Linux:

```bash
cd playground
npx playwright install --with-deps chromium
```

Then run them from the root of the repository:

```bash
npm run test:e2e
```

They use their own port and database, so they can run next to the playground. Building the admin takes a few GB of memory. After changing only a test, skip the build with `npm test --prefix playground`.

Use these tests for what depends on the real admin, such as its pages, styles and router. Everything else is quicker to test in [tests](../tests).

## Strapi versions

Pull requests are tested with the version of Strapi in `package-lock.json`. Every Monday the tests run with the latest version of Strapi 5, to find out about changes in the admin that break an injection.
