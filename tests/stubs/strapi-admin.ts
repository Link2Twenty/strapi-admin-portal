import { vi } from "vitest";

/** Stands in for the client of Strapi, which can't be loaded without the whole admin */
export const get = vi.fn();

export const getFetchClient = () => ({ get });
