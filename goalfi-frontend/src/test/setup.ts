import "@testing-library/jest-dom";

// Guarded: this setup file runs for every test, including the ones that opt
// into the `node` environment (see rpcFallback.test.ts) where there is no DOM.
if (typeof window !== "undefined") {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
    }),
  });
}
