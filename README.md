# Strapi Admin Portal

> The Portal Gun for Strapi Admin. Seamlessly mount React components into specific DOM selectors across any admin route.

## Introduction

`strapi-admin-portal` allows you to inject React components into any part of the Strapi Admin interface using DOM selectors. While Strapi provides built-in injection zones, they don't cover every use case. This library gives you the power to place your custom components exactly where you need them—whether it's inside a specific form, next to a button, or in the sidebar—by targeting DOM elements directly.

It handles:
- **Route Monitoring**: Only specific components mount when the admin route matches.
- **Lazy Loading**: Components are loaded dynamically.
- **Context**: Injected components have access to the Strapi Redux store, router, translations and configurations via wrapped providers.
- **Cleanup**: Automatically unmounts components to prevent memory leaks.
- **Isolation**: A component that crashes is logged and removed, without affecting other injections or the admin.
- **Re-rendering**: Components follow their target element when Strapi replaces it.

## Requirements

- Strapi v5 (This package uses the new admin APIs)
- React 18

## Installation

```bash
npm install strapi-admin-portal
# or
yarn add strapi-admin-portal
```

## Usage

### 1. Initialize the Plugin

In your Strapi Admin's entry point (usually `src/admin/app.tsx` or `src/admin/app.js`), initialize the injection system during the `register` phase.

```tsx
import type { StrapiApp } from '@strapi/strapi/admin';
import { initialiseInjections } from 'strapi-admin-portal';

export default {
  config: {
    locales: [],
  },
  register(app: StrapiApp) {
    // Initialize the portal system and get the helper methods
    const { registerRoute } = initialiseInjections(app);

    // Register your custom injections here
    registerRoute({
      // 1. The admin route where the component should appear
      route: '/me', 
      
      // 2. The CSS selector for the element to mount AFTER
      // Warning: Selectors can be fragile if Strapi changes its internal DOM structure
      selector: 'main form button[type="submit"]', 
      
      // 3. Dynamic import of your component
      Component: () => import('./components/MyCustomButton'), 
    });
  },
};
```

### 2. Creating an Injected Component

Your component is a standard React component. It is rendered outside of Strapi's own React tree, so it is automatically wrapped with the providers it needs to use:

- **Design system**: Components from `@strapi/design-system`, in the theme of the user.
- **Translations**: `useIntl` from `react-intl`.
- **Redux store**: `useSelector` and `useDispatch` from `react-redux`.
- **Router**: `useNavigate`, `useLocation` and `Link` from `react-router-dom`. Use absolute paths without the admin base path, such as `/content-manager`.
- **Configurations**: [`useConfigurations`](#useconfigurations) from this package.

See [Unsupported Hooks](#unsupported-hooks) for the ones that don't work.

```tsx
// src/admin/components/MyCustomButton.tsx
import React from 'react';
import { Button } from '@strapi/design-system';

const MyCustomButton = () => {
  return (
    <div style={{ marginTop: '1rem' }}>
      <Button variant="secondary" onClick={() => alert('Clicked!')}>
        Wait, I'm new here!
      </Button>
    </div>
  );
};

export default MyCustomButton;
```

## API Reference

### `initialiseInjections(app)`

Initializes the portal system on the Strapi app instance.

- **app**: The `StrapiApp` instance provided by `register`.
- **Returns**: An object containing `registerRoute`, `unregisterRoute`, and `routes`, the currently registered injections.

### `registerRoute(options)`

Registers a component to be injected.

#### Options:

| Property | Type | Description |
|----------|------|-------------|
| `route` | `string \| string[]` | The path pattern to target, or a list of them, with or without the admin base path (e.g., `/me` or `/admin/me`). Supports parameters, optional segments and a wildcard, see [Route Matching](#route-matching--parameters). |
| `selector` | `string` | A valid CSS selector. The library waits for this element to appear in the DOM, however long that takes, and mounts your component next to it, or in it. |
| `position` | `string` (optional) | Where to put your component: `before` or `after` the element, `prepend` or `append` to put it inside at the start or end, or `replace` to show it instead of the element. Defaults to `after`. |
| `Component` | `() => Promise<{ default: ComponentType }>` | A function that returns a dynamic import of your component. |
| `permissions` | `Permission[]` (optional) | The Strapi permissions a user needs to see the component, e.g. `[{ action: 'plugin::content-manager.explorer.read', subject: 'api::article.article' }]`. They need all of them, and leaving out `subject` matches any. |
| `id` | `string` (optional) | A unique identifier. If not provided, one is generated. Useful if you need to programmatically unregister the route later. A second injection with the same `id` is skipped with a warning.<br><br>It is also the DOM id of the element your component is rendered in. If the page already has an element with this id, that element is emptied and used instead, wherever it is. |

The type of these options is exported as `InjectRouteOptions`.

#### Route Matching & Parameters

The `route` property supports simplified pattern matching:

- **Exact Match**: `/me` matches only the `/me` page of the admin.
- **Base Path**: The admin base path (`/admin` by default) is optional, so `/me` and `/admin/me` are equivalent.
- **Parameters**: Segments starting with `:` are treated as parameters.
  - Example: `/content-manager/:kind/:uid` matches `/content-manager/collection-types/api::article.article`.
  - The captured values (e.g. `kind`, `uid`) are decoded and passed as props to your injected component.
- **Optional Segments**: Segments ending with `?` can be left out.
  - Example: `/settings/users/:id?` matches both `/settings/users` and `/settings/users/1`.
- **Wildcard**: A `*` at the end matches the rest of the path, including nothing at all.
  - Example: `/content-manager/*` matches every page of the content manager. The rest of the path is passed as the `*` prop (`props['*']`).
- **Multiple Routes**: Pass an array to use the same component on several pages. The first pattern that matches provides the parameters.
  - Example: `['/me', '/settings/users/:id']`.

> **Note**: The path is split by `/`. Without optional segments or a wildcard, the segment count must match exactly.

#### Component Lifecycle

Your component is mounted for as long as the route matches and the target element is on the page:

- **The target is removed**: Your component is unmounted, and mounted again (with fresh state) when the target returns.
- **The target is replaced**: Your component moves to the new element and keeps its state, unless the page (its path) changed too.
- **Only the route parameters change**: If the target stays on the page, your component receives the new parameters as props and keeps its state.

The component is loaded and its permissions are checked once per visit to a matching route. If access is denied or loading fails, it is tried again on the next navigation. Permissions are also checked again on the next navigation after the user's token has changed.

The user's permissions are requested once and shared by every injection. A change to their role only has an effect after they reload the page, log in again or have their token refreshed.

With `position: 'replace'`, the element is hidden rather than removed, and only while your component is showing. If your component crashes, the element comes back.

### `unregisterRoute(id)`

Removes a registered injection route, along with its component if it is mounted.

- **id**: The unique identifier of the route to remove.

### `useConfigurations()`

Returns the configurations of the admin, such as `authLogo`, `menuLogo`, `locales`, `themes` and `translations`. It can only be used in an injected component.

```tsx
import { useConfigurations } from 'strapi-admin-portal';

const Logo = () => {
  const { menuLogo } = useConfigurations();

  return <img src={menuLogo} alt="" />;
};

export default Logo;
```

## Visual Example

Imagine you want to add a "Terms of Service" reminder below the "Login" button on the Login page (`/admin/auth/login`).

1. **Find the Selector**: Inspect the DOM on the `/admin/auth/login` page. Find the "Login" button. Let's say it's reachable via `form button[type="submit"]`.
2. **Register**:
   ```ts
   registerRoute({
     route: '/admin/auth/login',
     selector: 'form button[type="submit"]',
     Component: () => import('./components/TermsReminder'),
   });
   ```
3. **Result**: When you navigate to `/admin/auth/login`, the library watches for the selector. Once found, it renders your component right after it.

## Caveats

- **DOM Fragility**: Because this library relies on CSS selectors to find insertion points, updates to Strapi's UI (class names, structure) might break your selectors. Always double-check your selectors when upgrading Strapi versions.
- **React Router**: Don't wrap your component in a router of its own, as React Router doesn't allow one inside another.
- **Performance**: The library uses a single `MutationObserver` to watch for DOM elements, which is only active while a registered route matches the current page. It reacts to elements being added or removed, not to attribute changes.

### Unsupported Hooks

Strapi doesn't make the providers of these hooks available in a way that can be used safely:

- `useNotification`: Does nothing, without an error.
- `useAuth` and `useStrapiApp`: Return `undefined`.
- `useRBAC`: Throws an error. Use the `permissions` option to only show your component to certain users.
- `useParams`: Is always empty. The route parameters are passed as props instead.
- `useBlocker`, `useFetcher` and other data hooks of React Router: Throw an error.
- `useQuery` from `react-query`: Throws an error, unless you wrap your component in a `QueryClientProvider`.

## Contributing

The repository has a [playground](https://github.com/Link2Twenty/strapi-admin-portal/tree/main/playground), a small Strapi application to try your changes in. Run `npm test` for the unit tests and `npm run test:e2e` for the tests in a real Strapi admin.

## License

MIT
