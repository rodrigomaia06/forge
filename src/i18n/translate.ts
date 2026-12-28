/**
 * Typed interface translation. A key is `area.name`; the English value decides its parameters, so a missing or
 * misspelled key or parameter is a type error. A value with plural forms takes `count`.
 */
import type { en } from './en';
import type { Language } from './languages';
import { messages, type MessageKey } from './messages';
import { pluralCategory } from './plurals';

type English = typeof en;
type MessageFor<Key extends MessageKey> = Key extends `${infer Area}.${infer Name}`
  ? Area extends keyof English
    ? Name extends keyof English[Area]
      ? English[Area][Name]
      : never
    : never
  : never;
type Placeholders<Text> = Text extends `${string}{${infer Name}}${infer Rest}`
  ? Name | Placeholders<Rest>
  : never;
type ParamsFor<Message> = Message extends string
  ? { [Name in Placeholders<Message>]: string | number }
  : { count: number } & {
      [Name in Exclude<Placeholders<Message[keyof Message]>, 'count'>]: string | number;
    };
type Arguments<Params> = keyof Params extends never ? [] : [params: Params];

export type Translate = <Key extends MessageKey>(
  key: Key,
  ...args: Arguments<ParamsFor<MessageFor<Key>>>
) => string;

function lookup(language: Language, key: string): string | Record<string, string> | undefined {
  const dot = key.indexOf('.');
  const area = messages[language]?.[key.slice(0, dot) as keyof English] as
    | Record<string, string | Record<string, string>>
    | undefined;
  return area?.[key.slice(dot + 1)];
}

function createTranslate(language: Language): Translate {
  return (key, ...args) => {
    const params = args[0] as Record<string, string | number> | undefined;
    const translated = lookup(language, key);
    const message = translated ?? lookup('en', key) ?? key;
    const text =
      typeof message === 'string'
        ? message
        : (message[pluralCategory(translated ? language : 'en', Number(params?.count))] ??
          message.other ??
          message.many ??
          key);
    return params
      ? text.replace(/\{(\w+)\}/g, (match, name: string) =>
          name in params ? String(params[name]) : match,
        )
      : text;
  };
}

const translators = new Map<Language, Translate>();

/** One stable function per language, so it can be a hook dependency. */
export function translator(language: Language): Translate {
  let translate = translators.get(language);
  if (!translate) {
    translate = createTranslate(language);
    translators.set(language, translate);
  }
  return translate;
}

let currentLanguage: Language = 'en';
let current = translator(currentLanguage);

export function setCurrentLanguage(language: Language): void {
  currentLanguage = language;
  current = translator(language);
}

/** A label as it reads inside a sentence: lower case, except in German, whose nouns keep their capital. */
export function midSentence(label: string): string {
  return currentLanguage === 'de' ? label : label.toLocaleLowerCase();
}

/**
 * The interface language for code without a hook: notifications, native modules, errors raised by the data
 * layer and plain formatting helpers. A component that renders such a helper's text must call useT() itself and
 * list `t` in the memo that holds the text, or it will not update when the language changes.
 */
export function currentTranslate(): Translate {
  return current;
}
