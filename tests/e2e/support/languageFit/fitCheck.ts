/**
 * The fit check. `checkFit` runs inside the page (it must not use anything outside itself) over the topmost layer:
 * the last open dialog, else the page. Geometry uses the glyph box of each line: its Range rect horizontally and
 * 0.9 em around the middle vertically, so the empty leading of a line never counts. `compareWithEnglish` adds the
 * faults only the same state in English can show.
 */

export type FlagType =
  | 'truncated' // cut by its own ellipsis, line clamp or width
  | 'clipped' // cut by an ancestor that hides its overflow
  | 'outside' // beyond its painted card, chip, button or the screen
  | 'tight' // closer than 2 px to the painted edge
  | 'ring' // a corner outside the inner circle of a round container
  | 'overlap' // over other text or an icon
  | 'word-break' // a word split across lines
  | 'wraps' // more lines than English's single line
  | 'uneven'; // siblings that are equally tall in English differ

export interface Flag {
  type: FlagType;
  /** `name` is a user's own entity name, which may ellipsise; `label` is Forge's text, which may not. */
  kind: 'label' | 'name';
  text: string;
  key: string;
  detail: string;
}

export interface PageFit {
  flags: Flag[];
  texts: { key: string; text: string; lines: number; kind: 'label' | 'name' }[];
  boxes: { key: string; parent: string; height: number; text: string }[];
}

export function checkFit({ names }: { names: string[] }): PageFit {
  type Box = { left: number; right: number; top: number; bottom: number };
  type Item = { el: Element; key: string; text: string; kind: 'label' | 'name'; lines: Box[]; ink: Box[]; layer: Element };

  const unblock = document.createElement('style');
  unblock.textContent = '*{pointer-events:auto !important}';
  document.head.appendChild(unblock);

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const css = (el: Element) => getComputedStyle(el);
  const opacityOf = (el: Element | null): number => {
    let value = 1;
    for (let node = el; node; node = node.parentElement) value *= Number(css(node).opacity);
    return value;
  };
  /** The navigator keeps inactive tabs mounted, stacked behind the active one. */
  const behind = (el: Element) => {
    for (let node: Element | null = el; node; node = node.parentElement) if (css(node).zIndex === '-1') return true;
    return false;
  };
  /** Inside a zero-size box that hides its overflow, as a dropdown's measuring copy of its options is. */
  const collapsed = (el: Element) => {
    for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
      const rect = node.getBoundingClientRect();
      if ((rect.width === 0 || rect.height === 0) && css(node).overflow === 'hidden') return true;
    }
    return false;
  };
  const shown = (el: Element) => {
    if (css(el).visibility !== 'visible' || opacityOf(el) < 0.1 || behind(el) || collapsed(el)) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0.5 && rect.height > 0.5;
  };
  const dialogs = [...document.querySelectorAll('[aria-modal="true"], [role="dialog"], [role="alertdialog"]')].filter(
    (el) => el.getBoundingClientRect().height > 0 && opacityOf(el) > 0.1,
  );
  const outer = dialogs.filter((el) => !dialogs.some((other) => other !== el && other.contains(el)));
  const root: Element = outer[outer.length - 1] ?? document.body;

  const testIds = new Map<Element, string>();
  const seenIds = new Map<string, number>();
  for (const el of document.querySelectorAll('[data-testid]')) {
    const id = el.getAttribute('data-testid') as string;
    const n = seenIds.get(id) ?? 0;
    seenIds.set(id, n + 1);
    testIds.set(el, `${id}#${n}`);
  }
  /** The nearest testID and the child path below it: the same in every language. */
  const keyOf = (el: Element) => {
    const path: number[] = [];
    let node: Element | null = el;
    while (node && !testIds.has(node) && node !== document.body) {
      path.unshift(node.parentElement ? Array.prototype.indexOf.call(node.parentElement.children, node) : 0);
      node = node.parentElement;
    }
    return `${(node && testIds.get(node)) ?? 'body'}>${path.join('.')}`;
  };

  const scrolls = (value: string) => value === 'auto' || value === 'scroll';
  const hides = (value: string) => value === 'hidden' || value === 'clip';
  /** The scroll container an element moves with. Only elements of one layer can collide. */
  const layerOf = (el: Element): Element => {
    for (let node = el.parentElement; node && node !== root; node = node.parentElement) {
      const style = css(node);
      if (scrolls(style.overflowY) || scrolls(style.overflowX)) return node;
    }
    return root;
  };
  const alphaOf = (color: string) => {
    if (color === 'transparent') return 0;
    const parts = color.match(/[\d.]+/g);
    return parts && parts.length === 4 ? Number(parts[3]) : 1;
  };
  const nameKind = (text: string): 'label' | 'name' =>
    names.some((name) => text.includes(name) || (text.length > 12 && name.startsWith(text))) ? 'name' : 'label';

  const lineBoxes = (rects: DOMRect[]): Box[] => {
    const lines: Box[] = [];
    for (const rect of rects) {
      if (rect.width < 0.5 || rect.height < 0.5) continue;
      const middle = (rect.top + rect.bottom) / 2;
      const line = lines.find((item) => middle > item.top && middle < item.bottom);
      if (line) {
        line.left = Math.min(line.left, rect.left);
        line.right = Math.max(line.right, rect.right);
      } else lines.push({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom });
    }
    return lines;
  };
  const inkOf = (line: Box, size: number): Box => {
    const middle = (line.top + line.bottom) / 2;
    return { left: line.left, right: line.right, top: middle - size * 0.45, bottom: middle + size * 0.45 };
  };

  const flags: Flag[] = [];
  const flag = (item: Pick<Item, 'key' | 'text' | 'kind'>, type: FlagType, detail: string) => {
    if (!flags.some((other) => other.type === type && other.key === item.key)) {
      flags.push({ type, kind: item.kind, text: item.text, key: item.key, detail });
    }
  };
  const round = (value: number) => Math.round(value * 10) / 10;

  const nodes = new Map<Element, Text[]>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const parent = node.parentElement;
    if (!parent || !node.data.trim() || parent.closest('svg, style, script, noscript')) continue;
    nodes.set(parent, [...(nodes.get(parent) ?? []), node]);
  }

  /**
   * Painted over: by another layer (a dock, a sticky header: a different scroll position shows it), or from end to end
   * by opaque neighbours (a swipe action under its row, a page under a confirmation card).
   */
  const paintedOver = (el: Element, layer: Element, first: Box, last: Box) => {
    // Only what its list shows can be hit: something scrolled out of it is brought to the middle and back.
    const middleY = (first.top + first.bottom) / 2;
    const start = layer.scrollTop;
    const view = layer.getBoundingClientRect();
    if (middleY <= Math.max(0, view.top) || middleY >= Math.min(vh, view.bottom)) layer.scrollTop += middleY - vh / 2;
    const y = middleY - (layer.scrollTop - start);
    const lastY = y + (last.top + last.bottom) / 2 - middleY;
    const left = Math.max(first.left, 0);
    const right = Math.min(first.right, vw);
    const above = (x: number, row = y) => {
      const cover: Element[] = [];
      for (const hit of document.elementsFromPoint(x, row)) {
        if (hit === el || el.contains(hit) || hit.contains(el)) break;
        const style = css(hit);
        const opaque = alphaOf(style.backgroundColor) > 0.6;
        // An icon over a label in the same layer is a fault, not a cover.
        const paints = opaque || (layerOf(hit) !== layer && (hit.tagName === 'svg' || style.backdropFilter?.includes('blur')));
        if (paints && opacityOf(hit) > 0.6) cover.push(hit);
      }
      return cover;
    };
    let covered = false;
    if (y > 0 && y < vh && right > left) {
      const middle = above((left + right) / 2);
      covered =
        middle.some((hit) => layerOf(hit) !== layer && !layer.contains(hit)) ||
        (middle.length > 0 && above(left + 1).length > 0 && above(right - 1).length > 0 && above(last.left + 1, lastY).length > 0);
    }
    layer.scrollTop = start;
    return covered;
  };

  const items: Item[] = [];
  const range = document.createRange();
  for (const [el, texts] of nodes) {
    if (!shown(el)) continue;
    const size = parseFloat(css(el).fontSize);
    const lines = lineBoxes(
      texts.flatMap((node) => {
        range.selectNodeContents(node);
        return [...range.getClientRects()];
      }),
    );
    if (!lines.length || lines.every((line) => line.right <= 0 || line.left >= vw)) continue;
    const text = texts.map((node) => node.data).join('').trim();
    const item: Item = { el, key: keyOf(el), text, kind: nameKind(text), lines, ink: lines.map((line) => inkOf(line, size)), layer: layerOf(el) };
    if (paintedOver(el, item.layer, lines[0], lines[lines.length - 1])) continue;
    items.push(item);
  }

  const circles = [...root.querySelectorAll('svg circle')].flatMap((circle) => {
    const style = css(circle);
    const svg = circle.closest('svg') as SVGSVGElement;
    if (style.stroke === 'none' || style.fill !== 'none' || !shown(svg)) return [];
    const r = Number(circle.getAttribute('r'));
    const rect = svg.getBoundingClientRect();
    const scale = rect.width / (svg.viewBox?.baseVal?.width || rect.width);
    if (r * scale < 12) return [];
    return [{
      host: svg.parentElement as Element,
      x: rect.left + Number(circle.getAttribute('cx')) * scale,
      y: rect.top + Number(circle.getAttribute('cy')) * scale,
      inner: (r - parseFloat(style.strokeWidth) / 2) * scale,
    }];
  });

  const painted = (el: Element) => {
    const style = css(el);
    const border = parseFloat(style.borderTopWidth) > 0 && parseFloat(style.borderBottomWidth) > 0 && alphaOf(style.borderTopColor) > 0.05;
    return alphaOf(style.backgroundColor) > 0.03 || border || style.boxShadow !== 'none';
  };
  const corners = (box: Box) => [[box.left, box.top], [box.right, box.top], [box.left, box.bottom], [box.right, box.bottom]];
  /** How far a point is inside a rounded rectangle; negative when outside. */
  const depth = (x: number, y: number, box: Box, radius: number) => {
    const dx = Math.max(box.left + radius - x, x - (box.right - radius), 0);
    const dy = Math.max(box.top + radius - y, y - (box.bottom - radius), 0);
    if (dx > 0 && dy > 0) return radius - Math.hypot(dx, dy);
    return Math.min(x - box.left, box.right - x, y - box.top, box.bottom - y);
  };

  for (const item of items) {
    const { el } = item;
    const own = css(el);

    const clamp = own.getPropertyValue('-webkit-line-clamp');
    const element = el as HTMLElement;
    const cutWide = hides(own.overflowX) && element.scrollWidth > element.clientWidth + 1;
    const cutTall = (hides(own.overflowY) || (!!clamp && clamp !== 'none')) && element.scrollHeight > element.clientHeight + 2;
    if (cutWide || cutTall) {
      flag(item, 'truncated', cutWide ? `needs ${element.scrollWidth} px of ${element.clientWidth}` : `needs ${element.scrollHeight} px of height ${element.clientHeight}`);
    }

    // What the element cuts off itself is not on screen: measure only the visible part from here on.
    if (cutWide || cutTall) {
      const own = element.getBoundingClientRect();
      const visible = (box: Box) => box.top < own.bottom - 1;
      const trim = (box: Box) => ({ ...box, left: Math.max(box.left, own.left), right: Math.min(box.right, own.right) });
      item.lines = item.lines.filter(visible).map(trim);
      item.ink = item.ink.filter(visible).map(trim);
    }
    const { lines, ink } = item;

    // Ancestors that hide overflow, until a scroll container makes the rest of that axis reachable.
    let scrollX = scrolls(own.overflowX);
    let scrollY = scrolls(own.overflowY);
    for (let node = el.parentElement; node && node !== document.body && !(scrollX && scrollY); node = node.parentElement) {
      const style = css(node);
      const rect = node.getBoundingClientRect();
      if (!scrollX && hides(style.overflowX)) {
        // The space a line breaks at hangs past the right edge and shows nothing.
        const space = (index: number) => (index < lines.length - 1 ? parseFloat(own.fontSize) * 0.3 : 0);
        const over = Math.max(...lines.map((line, index) => Math.max(rect.left - line.left, line.right - space(index) - rect.right)));
        if (over > 1 && !cutWide) flag(item, 'clipped', `${round(over)} px past a hidden edge at the side`);
      }
      if (!scrollY && hides(style.overflowY) && !cutTall) {
        const over = Math.max(...ink.map((line) => Math.max(rect.top - line.top, line.bottom - rect.bottom)));
        if (over > 1) flag(item, 'clipped', `${round(over)} px past a hidden top or bottom edge`);
      }
      scrollX ||= scrolls(style.overflowX);
      scrollY ||= scrolls(style.overflowY);
    }
    if (!scrollX) {
      const over = Math.max(...lines.map((line) => Math.max(1.5 - line.left, line.right - (vw - 1.5))));
      if (over > 0) flag(item, 'outside', `${round(over)} px past the screen's side`);
    }

    let container: Element | null = el;
    let pressable: Element | null = null;
    while (container && container !== root && container !== document.body) {
      if (!pressable && container.matches('[role="button"], [role="tab"], [role="radio"], [role="checkbox"]')) pressable = container;
      if (painted(container)) break;
      container = container.parentElement;
    }
    // A line scrolled out of a list inside the card (a picker wheel) has not spilled out of the card.
    const view = item.layer.getBoundingClientRect();
    const scrolledAway = !!container && item.layer !== root && container.contains(item.layer) && ink.some((line) => line.top < view.top || line.bottom > view.bottom);
    if (!scrolledAway && container && container !== root && container !== document.body) {
      const rect = container.getBoundingClientRect();
      if (rect.width < vw || rect.height < vh * 0.9) {
        const style = css(container);
        const border = parseFloat(style.borderTopWidth) || 0;
        const raw = style.borderTopLeftRadius;
        const radius = Math.min(raw.endsWith('%') ? (parseFloat(raw) / 100) * rect.width : parseFloat(raw) || 0, rect.width / 2, rect.height / 2);
        const inner = { left: rect.left + border, right: rect.right - border, top: rect.top + border, bottom: rect.bottom - border };
        const least = Math.min(...ink.flatMap((line) => corners(line).map(([x, y]) => depth(x, y, inner, Math.max(0, radius - border)))));
        const circle = Math.abs(rect.width - rect.height) < 2 && radius >= rect.width / 2 - 1;
        const size = `${round(rect.width)}x${round(rect.height)}`;
        if (least < -0.5) flag(item, circle ? 'ring' : 'outside', `${round(-least)} px outside its ${size} ${circle ? 'circle' : 'container'}`);
        else if (least < 1.75 && !circle) flag(item, 'tight', `${round(least)} px from the edge of its ${size} container`);
      }
    }
    if (pressable && pressable !== container) {
      const rect = pressable.getBoundingClientRect();
      const over = Math.max(...lines.map((line) => Math.max(rect.left - line.left, line.right - rect.right)));
      if (over > 1) flag(item, 'outside', `${round(over)} px wider than its button`);
    }

    for (const circle of circles) {
      if (!circle.host.contains(el)) continue;
      const far = Math.max(...ink.flatMap((line) => corners(line).map(([x, y]) => Math.hypot(x - circle.x, y - circle.y))));
      if (far > circle.inner + 0.25) {
        const width = Math.max(...lines.map((line) => line.right - line.left));
        flag(item, 'ring', `${round(far - circle.inner)} px into the ring (${round(width)} px wide, ${lines.length} line(s), inner diameter ${round(circle.inner * 2)})`);
      }
    }

    for (const node of nodes.get(el) as Text[]) {
      for (const match of node.data.matchAll(/[^\s\-\u2010\u2013\u2014/·]+/g)) {
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        if (lineBoxes([...range.getClientRects()]).length > 1) flag(item, 'word-break', `"${match[0]}" is split across lines`);
      }
    }
  }

  const icons = [...root.querySelectorAll('svg')]
    .filter((svg) => {
      const rect = svg.getBoundingClientRect();
      return rect.width > 0 && rect.width <= 48 && rect.height <= 48 && shown(svg);
    })
    .map((svg) => ({ el: svg as Element, box: svg.getBoundingClientRect() as Box, layer: layerOf(svg) }))
    .filter((icon) => !paintedOver(icon.el, icon.layer, icon.box, icon.box));
  const collide = (a: Box, b: Box) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  items.forEach((item, index) => {
    for (const other of items.slice(index + 1)) {
      if (other.layer !== item.layer || other.el.contains(item.el) || item.el.contains(other.el)) continue;
      if (item.ink.some((a) => other.ink.some((b) => collide(a, b)))) flag(item, 'overlap', `over the text "${other.text}"`);
    }
    for (const icon of icons) {
      if (icon.layer !== item.layer || item.el.contains(icon.el)) continue;
      if (item.ink.some((a) => collide(a, icon.box))) flag(item, 'overlap', 'over an icon');
    }
  });

  const canvas = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
  for (const input of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) {
    const text = input.value || input.placeholder;
    if (!text || !shown(input)) continue;
    const style = css(input);
    canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const room = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const width = canvas.measureText(text).width;
    // Words typed into a one-line field scroll inside it; a number has to be readable whole.
    const typed = input.tagName === 'INPUT' && !!input.value && /\p{L}/u.test(text);
    const item = { key: keyOf(input), text, kind: typed ? ('name' as const) : input.value ? nameKind(text) : ('label' as const) };
    if (input.tagName === 'INPUT') {
      if (width > room + 1) flag(item, 'truncated', `${input.value ? 'value' : 'placeholder'} needs ${round(width)} px of ${round(room)}`);
    } else {
      const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
      const need = input.value ? input.scrollHeight : Math.ceil(width / Math.max(1, room)) * lineHeight;
      if (need > input.clientHeight + 2) flag(item, 'truncated', `needs ${round(need)} px of height ${input.clientHeight}`);
    }
  }

  // Heights of controls, testID boxes and painted tiles that share a parent, for the comparison with English.
  const boxes: PageFit['boxes'] = [];
  for (const el of root.querySelectorAll('div, button, a')) {
    if (!el.parentElement || el.parentElement.children.length < 2 || !el.textContent?.trim()) continue;
    if (!el.matches('[role="button"], [role="tab"], [role="radio"], [role="checkbox"], [data-testid]') && !painted(el)) continue;
    if (!shown(el)) continue;
    boxes.push({ key: keyOf(el), parent: keyOf(el.parentElement), height: round(el.getBoundingClientRect().height), text: el.textContent.trim().slice(0, 60) });
  }

  unblock.remove();
  return { flags, texts: items.map((item) => ({ key: item.key, text: item.text, lines: item.lines.length, kind: item.kind })), boxes };
}

/** The faults only a comparison with the same state in English can show. */
export function compareWithEnglish(page: PageFit, english: PageFit): Flag[] {
  const flags: Flag[] = [];
  const lines = new Map(english.texts.map((item) => [item.key, item.lines]));
  for (const item of page.texts) {
    if (item.kind === 'label' && lines.get(item.key) === 1 && item.lines > 1) {
      flags.push({ type: 'wraps', kind: item.kind, text: item.text, key: item.key, detail: `${item.lines} lines; English has 1` });
    }
  }
  const heights = new Map(page.boxes.map((box) => [box.key, box]));
  const groups = new Map<string, PageFit['boxes']>();
  for (const box of english.boxes) groups.set(box.parent, [...(groups.get(box.parent) ?? []), box]);
  for (const [parent, group] of groups) {
    const even = group.filter((box) => Math.abs(box.height - group[0].height) <= 1);
    const now = even.flatMap((box) => heights.get(box.key) ?? []);
    if (now.length < 2) continue;
    const values = now.map((box) => box.height);
    if (Math.max(...values) - Math.min(...values) > 2) {
      flags.push({
        type: 'uneven',
        kind: 'label',
        text: now.map((box) => box.text).join(' | '),
        key: parent,
        detail: `heights ${values.join(', ')} px; all ${even[0].height} in English`,
      });
    }
  }
  return flags;
}
