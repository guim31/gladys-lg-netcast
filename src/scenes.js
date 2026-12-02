// -----------------------------------------------------------------------------
// Scene action handlers (manifest `scene_actions`, Gladys 5.1+).
//
// The features already cover "turn off", "set the volume", "mute" and "go to
// channel N". This action reaches every other key of the remote (Home, OK,
// arrows, colour keys, Input…), repeated if asked, and returns how many
// presses were sent for the next actions of the scene.
// -----------------------------------------------------------------------------

export const SCENE_ACTIONS = {
  async send_key(hub, { fields = {} }) {
    const record = hub.target(fields.device || null);
    const presses = await hub.sendKey(record, String(fields.key ?? ''), fields.repeat ?? 1);
    return { presses };
  },
};
