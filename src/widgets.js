// -----------------------------------------------------------------------------
// Dashboard widgets (manifest `widgets`, Gladys 5.1+). The core keeps four
// buttons per widget, so the remote is two widgets a user places side by
// side, each bound to one TV (the first one when none is chosen):
//
//   - `remote`: the TV state, the channel or input on screen, the volume,
//     and Turn off, Volume −, Volume +, Mute (each button can be hidden);
//   - `keys`: four remote keys chosen in the settings (Channel −, Channel +,
//     Home, Back by default; "None" hides a slot).
//
// Muted is shown by the icon, never by the style (`primary` is invisible in
// dark mode, GladysAssistant/Gladys#3153).
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { channelLabel, fit } from './devices.js';
import { KEYS, KEY_ICONS, KEY_LABELS } from './netcast/keys.js';
import { ActionFailure, ERROR_TEXT, pick } from './texts.js';

// Action keys of the buttons: permanent once published (unique within a
// content, the core drops a button whose key is taken).
export const ACTIONS = Object.freeze({
  POWER: 'power',
  VOLUME_DOWN: 'volume_down',
  VOLUME_UP: 'volume_up',
  MUTE: 'mute',
});
export const KEY_SLOTS = 4;
export const KEY_ACTION = (index) => `key_${index}`;
export const NO_KEY = 'none';
export const DEFAULT_KEYS = Object.freeze(['channel_down', 'channel_up', 'home', 'back']);

// Short texts of the widgets.
export const TEXT = {
  pick: {
    en: 'No LG TV yet: type its address in the integration configuration.',
    fr: "Pas encore de téléviseur LG : saisissez son adresse dans la configuration de l'intégration.",
    de: 'Noch kein LG-Fernseher: gib seine Adresse in der Konfiguration der Integration ein.',
    es: 'Todavía no hay televisor LG: escriba su dirección en la configuración de la integración.',
  },
  unknown: {
    en: 'This TV is no longer in the configuration: choose another one.',
    fr: "Ce téléviseur n'est plus dans la configuration : choisissez-en un autre.",
    de: 'Dieser Fernseher ist nicht mehr in der Konfiguration: wähle einen anderen.',
    es: 'Este televisor ya no está en la configuración: elija otro.',
  },
  on: { en: 'On', fr: 'Allumé', de: 'An', es: 'Encendido' },
  off: { en: 'Off', fr: 'Éteint', de: 'Aus', es: 'Apagado' },
  waiting: { en: 'Waiting', fr: 'En attente', de: 'Warten', es: 'En espera' },
  pairing: {
    en: 'Pairing needed',
    fr: 'Appairage nécessaire',
    de: 'Kopplung nötig',
    es: 'Falta emparejar',
  },
  screen: { en: 'On screen', fr: "À l'écran", de: 'Auf dem Bildschirm', es: 'En pantalla' },
  volume: { en: 'Volume', fr: 'Volume', de: 'Lautstärke', es: 'Volumen' },
  muted: { en: 'Muted', fr: 'Muet', de: 'Stumm', es: 'Silenciado' },
  turnOff: { en: 'Turn off', fr: 'Éteindre', de: 'Ausschalten', es: 'Apagar' },
  volumeDown: KEY_LABELS.volume_down,
  volumeUp: KEY_LABELS.volume_up,
  mute: KEY_LABELS.mute,
};

export const DONE_TEXT = {
  en: (name) => `${name} turned off.`,
  fr: (name) => `${name} éteint.`,
  de: (name) => `${name} ausgeschaltet.`,
  es: (name) => `${name} apagado.`,
};

const t = (text, language) => pick(text, language);

function message(text, language) {
  return {
    ttl_seconds: 300,
    components: [{ type: 'text', variant: 'body', text: t(text, language) }],
  };
}

/** The record a widget shows, or the content to show instead. */
function recordFor(hub, settings, language) {
  if (!hub.published().length) {
    return { content: message(TEXT.pick, language) };
  }
  try {
    return { record: hub.target(settings?.device || null) };
  } catch {
    return { content: message(TEXT.unknown, language) };
  }
}

const shown = (settings, key) => settings?.[key] !== false && settings?.[key] !== 'false';

/** The TV row: its name in Gladys and its state. */
function tvRow(hub, record, language) {
  const label = fit(hub.nameOf(record), 40);
  const { on, paired } = record.snapshot;
  if (on === true && !paired) {
    return { label, icon: 'link', value: t(TEXT.pairing, language), color: WIDGET_COLORS.WARNING };
  }
  if (on === true) {
    return { label, icon: 'tv', value: t(TEXT.on, language), color: WIDGET_COLORS.SUCCESS };
  }
  if (on === false) {
    return { label, icon: 'tv', value: t(TEXT.off, language), color: WIDGET_COLORS.NEUTRAL };
  }
  return { label, icon: 'clock', value: t(TEXT.waiting, language), color: WIDGET_COLORS.NEUTRAL };
}

function remoteContent(hub, record, settings, language) {
  const items = [tvRow(hub, record, language)];
  const { on, paired, volume, channel } = record.snapshot;
  if (on && paired) {
    const screen = channelLabel(channel?.major > 0 ? channel : null) ?? channel?.input ?? null;
    if (screen) {
      items.push({
        label: t(TEXT.screen, language),
        icon: 'airplay',
        value: fit(screen, 40),
        color: WIDGET_COLORS.INFO,
      });
    }
    if (volume) {
      items.push({
        label: t(TEXT.volume, language),
        icon: volume.muted ? 'volume-x' : 'volume-2',
        value: volume.muted ? t(TEXT.muted, language) : volume.level,
        color: volume.muted ? WIDGET_COLORS.WARNING : WIDGET_COLORS.NEUTRAL,
      });
    }
  }
  const components = [{ type: 'status', items }];
  const button = (label, icon, key) => ({
    type: 'button',
    label: t(label, language),
    icon,
    style: 'secondary',
    action: { key },
  });
  if (on && shown(settings, 'show_power')) {
    components.push(button(TEXT.turnOff, 'power', ACTIONS.POWER));
  }
  if (shown(settings, 'show_volume')) {
    components.push(button(TEXT.volumeDown, 'volume-1', ACTIONS.VOLUME_DOWN));
    components.push(button(TEXT.volumeUp, 'volume-2', ACTIONS.VOLUME_UP));
  }
  if (shown(settings, 'show_mute')) {
    components.push(
      button(TEXT.mute, volume?.muted && on ? 'check-circle' : 'volume-x', ACTIONS.MUTE),
    );
  }
  return { ttl_seconds: on ? 30 : 120, components };
}

/** The four keys of a `keys` widget, from its settings (null: hidden slot). */
export function chosenKeys(settings = {}) {
  return Array.from({ length: KEY_SLOTS }, (_, index) => {
    const value = settings?.[`key_${index + 1}`];
    if (value === NO_KEY) {
      return null;
    }
    return KEYS.includes(value) && value !== 'power' ? value : DEFAULT_KEYS[index];
  });
}

function keysContent(hub, record, settings, language) {
  const components = [{ type: 'status', items: [tvRow(hub, record, language)] }];
  chosenKeys(settings).forEach((key, index) => {
    if (!key) {
      return;
    }
    components.push({
      type: 'button',
      label: t(KEY_LABELS[key], language),
      icon: KEY_ICONS[key] ?? 'circle',
      style: 'secondary',
      action: { key: KEY_ACTION(index + 1), params: { key } },
    });
  });
  return { ttl_seconds: record.snapshot.on ? 60 : 120, components };
}

function actionRecord(hub, settings) {
  if (!hub.published().length) {
    throw new ActionFailure(ERROR_TEXT.noTv);
  }
  return hub.target(settings?.device || null);
}

export const WIDGETS = {
  remote: {
    async get(hub, { settings, language = 'en' }) {
      const { record, content } = recordFor(hub, settings, language);
      return content ?? remoteContent(hub, record, settings, language);
    },
    async action(hub, { actionKey, settings }) {
      const record = actionRecord(hub, settings);
      switch (actionKey) {
        case ACTIONS.POWER: {
          await hub.setPower(record, false);
          const name = hub.nameOf(record);
          return Object.fromEntries(
            Object.entries(DONE_TEXT).map(([lang, text]) => [lang, text(fit(name, 60))]),
          );
        }
        case ACTIONS.VOLUME_DOWN:
          await hub.sendKey(record, 'volume_down');
          return undefined;
        case ACTIONS.VOLUME_UP:
          await hub.sendKey(record, 'volume_up');
          return undefined;
        case ACTIONS.MUTE:
          await hub.sendKey(record, 'mute');
          return undefined;
        default:
          throw new Error(`Unknown action ${actionKey}`);
      }
    },
  },
  keys: {
    async get(hub, { settings, language = 'en' }) {
      const { record, content } = recordFor(hub, settings, language);
      return content ?? keysContent(hub, record, settings, language);
    },
    async action(hub, { actionKey, params = {}, settings }) {
      const record = actionRecord(hub, settings);
      const index = chosenKeys(settings).findIndex(
        (key, slot) => KEY_ACTION(slot + 1) === actionKey && key !== null,
      );
      // The key comes from the settings (params may be from a cached content).
      const key = index >= 0 ? chosenKeys(settings)[index] : params.key;
      await hub.sendKey(record, String(key ?? ''));
      return undefined;
    },
  },
};
