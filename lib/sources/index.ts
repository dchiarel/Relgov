import { alrsSource } from "./alrs";
import { camaraSource } from "./camara";
import { senadoSource } from "./senado";
import type { House, Source } from "./types";

export * from "./types";

export function sourceFor(house: House, fetchImpl: typeof fetch = fetch): Source {
  switch (house) {
    case "alrs":
      return alrsSource(fetchImpl);
    case "camara":
      return camaraSource(fetchImpl);
    case "senado":
      return senadoSource(fetchImpl);
  }
}
