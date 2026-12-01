import { describe, expect, it, vi } from "vitest";
import {
  VERIFIED_SOLAR_SYSTEM_NASA_IDS,
  queryOfficialNasaImage,
  resolveCanonicalSolarBodyKey,
  selectVerifiedNasaItem,
} from "@/lib/astronomy/nasaMediaResolver";

describe("nasaMediaResolver", () => {
  it("resolves canonical Solar System bodies to their exact verified NASA PIA IDs", () => {
    expect(resolveCanonicalSolarBodyKey("Jupiter")).toBe("jupiter");
    expect(resolveCanonicalSolarBodyKey("Saturn")).toBe("saturn");
    expect(resolveCanonicalSolarBodyKey("Venus")).toBe("venus");
    expect(resolveCanonicalSolarBodyKey("The Sun")).toBe("sun");
    expect(resolveCanonicalSolarBodyKey("Orion Nebula")).toBeNull();

    expect(VERIFIED_SOLAR_SYSTEM_NASA_IDS.jupiter).toBe("PIA04866");
    expect(VERIFIED_SOLAR_SYSTEM_NASA_IDS.saturn).toBe("PIA06193");
    expect(VERIFIED_SOLAR_SYSTEM_NASA_IDS.venus).toBe("PIA23791");
  });

  it("queries NASA by exact nasa_id for Jupiter, Saturn, and Venus (never loose text search)", async () => {
    const requestedUrls: string[] = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);
      return {
        ok: true,
        json: async () => ({
          collection: {
            items: [
              {
                data: [
                  {
                    nasa_id: "PIA06193",
                    title: "The Greatest Saturn Portrait ...Yet",
                    center: "JPL",
                  },
                ],
                links: [
                  {
                    rel: "preview",
                    render: "image",
                    href: "http://images-assets.nasa.gov/image/PIA06193/PIA06193~medium.jpg",
                  },
                ],
              },
            ],
          },
        }),
      } as unknown as Response;
    });

    const res = await queryOfficialNasaImage("Saturn", { fetchImpl: mockFetch });
    expect(requestedUrls[0]).toBe("https://images-api.nasa.gov/search?nasa_id=PIA06193");
    expect(res?.imageUrl).toBe("https://images-assets.nasa.gov/image/PIA06193/PIA06193~medium.jpg");
    expect(res?.nasaId).toBe("PIA06193");
  });

  it("strictly rejects unrelated flyby shots, briefings, and artist concepts for non-planet targets", () => {
    const noisyItems = [
      {
        data: [{ nasa_id: "PIA14936", title: "Morning Star", description: "Venus in dawn sky" }],
        links: [{ rel: "preview", render: "image", href: "https://images-assets.nasa.gov/image/PIA14936/PIA14936~medium.jpg" }],
      },
      {
        data: [{ nasa_id: "PIA09200", title: "Orion Nebula Artist Concept", description: "Artist's concept" }],
        links: [{ rel: "preview", render: "image", href: "https://images-assets.nasa.gov/image/PIA09200/PIA09200~medium.jpg" }],
      },
      {
        data: [{ nasa_id: "PIA25434", title: "Orion Nebula in Infrared", center: "STScI" }],
        links: [{ rel: "preview", render: "image", href: "https://images-assets.nasa.gov/image/PIA25434/PIA25434~medium.jpg" }],
      },
    ];

    const picked = selectVerifiedNasaItem(noisyItems, "Orion Nebula");
    expect(picked?.nasaId).toBe("PIA25434");
    expect(picked?.title).toBe("Orion Nebula in Infrared");

    // Honest null when no item matches the requested object name
    expect(selectVerifiedNasaItem(noisyItems, "Sirius")).toBeNull();
  });
});
