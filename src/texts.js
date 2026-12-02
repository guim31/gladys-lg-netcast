// -----------------------------------------------------------------------------
// Texts produced by the container, in the four languages of the Gladys
// interface (German says "du", Spanish "usted"). A device integration does
// not receive the user's language: the `language` setting picks it.
// -----------------------------------------------------------------------------

import { ERROR_KINDS } from './netcast/client.js';

/** The text of a multi-language object in one language (English otherwise). */
export const pick = (text, language) => text[language] ?? text.en;

/**
 * An error Gladys shows in red, in the four languages: `message` is the
 * multi-language object (the SDK forwards it as is).
 */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.name = 'ActionFailure';
    this.message = text;
  }
}

/** Renders a table of functions `{ en: (...args) => string, ... }`. */
export const render = (table, ...args) =>
  Object.fromEntries(
    Object.entries(table).map(([lang, value]) => [
      lang,
      typeof value === 'function' ? value(...args) : value,
    ]),
  );

export const fail = (table, ...args) => new ActionFailure(render(table, ...args));

export const INIT_FAILED = {
  en: 'The integration could not start: see its logs.',
  fr: "L'intégration n'a pas pu démarrer : voir ses journaux.",
  de: 'Die Integration konnte nicht starten: sieh in ihre Protokolle.',
  es: 'La integración no pudo arrancar: consulte sus registros.',
};

// Connection status of the configuration screen.
export const CONNECTION_TEXT = {
  noTv: {
    en: 'Type the address of your LG TV, then save.',
    fr: "Saisissez l'adresse de votre téléviseur LG, puis enregistrez.",
    de: 'Gib die Adresse deines LG-Fernsehers ein und speichere.',
    es: 'Escriba la dirección de su televisor LG y guarde.',
  },
  badAddress: {
    en: 'An address of the configuration cannot be read: type an IP address such as 192.168.1.20.',
    fr: 'Une adresse de la configuration est illisible : saisissez une adresse IP comme 192.168.1.20.',
    de: 'Eine Adresse der Konfiguration ist ungültig: gib eine IP-Adresse wie 192.168.1.20 ein.',
    es: 'Una dirección de la configuración no es válida: escriba una IP como 192.168.1.20.',
  },
  noKey: {
    en: 'Pairing needed: run "Show the pairing key on the TV", then type the key and save.',
    fr: "Appairage nécessaire : lancez « Afficher la clé d'appairage sur le téléviseur », puis saisissez la clé et enregistrez.",
    de: 'Kopplung nötig: starte „Kopplungsschlüssel am Fernseher anzeigen“, gib dann den Schlüssel ein und speichere.',
    es: 'Hace falta emparejar: ejecute «Mostrar la clave de emparejamiento en el televisor», escriba la clave y guarde.',
  },
  badKey: {
    en: 'The TV refused the pairing key: show it again on the TV and type it as shown.',
    fr: "Le téléviseur refuse la clé d'appairage : affichez-la de nouveau et saisissez-la telle quelle.",
    de: 'Der Fernseher lehnt den Kopplungsschlüssel ab: zeige ihn erneut an und gib ihn genau so ein.',
    es: 'El televisor rechaza la clave de emparejamiento: muéstrela de nuevo y escríbala tal cual.',
  },
};

// Errors of the commands (feature changes, widget buttons, scene actions).
export const ERROR_TEXT = {
  [ERROR_KINDS.UNREACHABLE]: {
    en: 'The TV does not answer: it is off or its address changed.',
    fr: 'Le téléviseur ne répond pas : il est éteint ou son adresse a changé.',
    de: 'Der Fernseher antwortet nicht: er ist aus oder seine Adresse hat sich geändert.',
    es: 'El televisor no responde: está apagado o su dirección cambió.',
  },
  [ERROR_KINDS.NO_KEY]: CONNECTION_TEXT.noKey,
  [ERROR_KINDS.BAD_KEY]: CONNECTION_TEXT.badKey,
  [ERROR_KINDS.REFUSED]: {
    en: 'The TV refused the command.',
    fr: 'Le téléviseur a refusé la commande.',
    de: 'Der Fernseher hat den Befehl abgelehnt.',
    es: 'El televisor rechazó la orden.',
  },
  [ERROR_KINDS.PROTOCOL]: {
    en: 'Unexpected answer: is this an LG NetCast TV (2012-2014)?',
    fr: 'Réponse inattendue : est-ce bien un téléviseur LG NetCast (2012-2014) ?',
    de: 'Unerwartete Antwort: ist das ein LG-NetCast-Fernseher (2012-2014)?',
    es: 'Respuesta inesperada: ¿es un televisor LG NetCast (2012-2014)?',
  },
  noTv: {
    en: 'No LG TV is configured yet.',
    fr: "Aucun téléviseur LG n'est encore configuré.",
    de: 'Noch kein LG-Fernseher konfiguriert.',
    es: 'Todavía no hay ningún televisor LG configurado.',
  },
  unknownTv: {
    en: 'This TV is no longer in the configuration.',
    fr: "Ce téléviseur n'est plus dans la configuration.",
    de: 'Dieser Fernseher ist nicht mehr in der Konfiguration.',
    es: 'Este televisor ya no está en la configuración.',
  },
  noSlot: {
    en: 'No address is typed for this TV: type it and save first.',
    fr: "Aucune adresse n'est saisie pour ce téléviseur : saisissez-la et enregistrez d'abord.",
    de: 'Für diesen Fernseher ist keine Adresse eingetragen: gib sie ein und speichere zuerst.',
    es: 'No hay dirección para este televisor: escríbala y guarde primero.',
  },
  turnOn: {
    en: 'NetCast TVs cannot be turned on over the network: use the remote.',
    fr: "Les téléviseurs NetCast ne s'allument pas par le réseau : utilisez la télécommande.",
    de: 'NetCast-Fernseher lassen sich nicht über das Netzwerk einschalten: nimm die Fernbedienung.',
    es: 'Los televisores NetCast no se encienden por la red: use el mando.',
  },
  badKeyName: {
    en: 'Unknown remote key.',
    fr: 'Touche de télécommande inconnue.',
    de: 'Unbekannte Taste der Fernbedienung.',
    es: 'Tecla del mando desconocida.',
  },
  badChannel: {
    en: 'Type a channel number between 1 and 9999.',
    fr: 'Saisissez un numéro de chaîne entre 1 et 9999.',
    de: 'Gib eine Kanalnummer zwischen 1 und 9999 ein.',
    es: 'Escriba un número de canal entre 1 y 9999.',
  },
};

/** The error of a failed command, as an ActionFailure. */
export function commandFailure(err) {
  if (err instanceof ActionFailure) {
    return err;
  }
  return new ActionFailure(ERROR_TEXT[err?.kind] ?? ERROR_TEXT.refused);
}

// Reports of the configuration actions.
export const REPORT_TEXT = {
  keyShown: {
    en: (slot) =>
      `The pairing key is on the screen of TV ${slot}: type it in "Pairing key" and save.`,
    fr: (slot) =>
      `La clé d'appairage est affichée sur le téléviseur ${slot} : saisissez-la dans « Clé d'appairage » et enregistrez.`,
    de: (slot) =>
      `Der Kopplungsschlüssel steht auf Fernseher ${slot}: gib ihn unter „Kopplungsschlüssel“ ein und speichere.`,
    es: (slot) =>
      `La clave aparece en el televisor ${slot}: escríbala en «Clave de emparejamiento» y guarde.`,
  },
  ok: {
    en: (slot, name) => `TV ${slot} (${name}): connected and paired.`,
    fr: (slot, name) => `Téléviseur ${slot} (${name}) : connecté et appairé.`,
    de: (slot, name) => `Fernseher ${slot} (${name}): verbunden und gekoppelt.`,
    es: (slot, name) => `Televisor ${slot} (${name}): conectado y emparejado.`,
  },
  failed: {
    en: (slot, reason) => `TV ${slot}: ${reason}`,
    fr: (slot, reason) => `Téléviseur ${slot} : ${reason}`,
    de: (slot, reason) => `Fernseher ${slot}: ${reason}`,
    es: (slot, reason) => `Televisor ${slot}: ${reason}`,
  },
};
