// Profile sind einmalige Voreinstellungen. Manuelle Änderungen bleiben möglich.
export const PROFILES = {
  Sparsam: {
    renderScale: 0.75,
    reflection: false,
    bloom: false,
    shadows: false,
    plants: false,
    meadow: true,
    panorama: true,
    coast: false,
  },
  Mittel: {
    renderScale: 1,
    reflection: false,
    bloom: false,
    shadows: true,
    plants: true,
    meadow: true,
    panorama: true,
    coast: true,
  },
  Hoch: {
    renderScale: 1,
    reflection: true,
    bloom: true,
    shadows: true,
    plants: true,
    meadow: true,
    panorama: true,
    coast: true,
  },
};

export function applyProfile(name, params, on) {
  const profile = PROFILES[/** @type {keyof typeof PROFILES} */ (name)];
  if (!Object.hasOwn(PROFILES, name)) return;
  Object.assign(params, profile);
  on.renderScale(profile.renderScale);
  on.shadows(profile.shadows);
}
