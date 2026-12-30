// The clips, bodies and equipment of a talktofit-3d-exercises checkout, and Forge's own movements built with its method:
// scripts/exercise-motions/*.py are set files as in the checkout's motions/sets, with clip ids `forge-<Forge id>`.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const MOTIONS = join(import.meta.dirname, '../exercise-motions');
const sha = (...parts) => parts.reduce((hash, part) => hash.update(part), createHash('sha256')).digest('hex').slice(0, 16);

export class Source {
  constructor(checkout) {
    this.checkout = checkout;
    this.revision = execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    this.folders = [join(checkout, 'data')];
  }

  /**
   * Builds the clips that scripts/exercise-motions defines, in a copy of the checkout in the cache folder. A clip is
   * built again when the file that has it changes, or one beside it that this file imports.
   */
  build(clips) {
    const files = (existsSync(MOTIONS) ? readdirSync(MOTIONS) : []).filter((name) => name.endsWith('.py'));
    const texts = new Map(files.map((name) => [name, readFileSync(join(MOTIONS, name), 'utf8')]));
    const home = new Map();
    for (const [name, text] of texts) {
      // A file may write its ids without the prefix and add it in one place.
      for (const clip of clips) {
        if (text.includes(`'${clip}'`) || (clip.startsWith('forge-') && !home.has(clip) && text.includes(`'${clip.slice(6)}'`))) home.set(clip, name);
      }
    }
    const lost = clips.find((clip) => clip.startsWith('forge-') && !home.has(clip));
    if (lost) throw new Error(`No file in scripts/exercise-motions names '${lost}'`);
    if (!home.size) return;
    const copy = join(homedir(), '.cache/forge-exercise3d', `pack-${this.revision.slice(0, 12)}`);
    if (!existsSync(copy)) {
      mkdirSync(join(copy, '..'), { recursive: true });
      execFileSync('cp', ['--reflink=auto', '-r', this.checkout, copy]);
    }
    this.folders.unshift(join(copy, 'data'));
    for (const name of files) cpSync(join(MOTIONS, name), join(copy, 'motions/sets', name));
    const stamps = join(copy, 'forge-built.json');
    const built = existsSync(stamps) ? JSON.parse(readFileSync(stamps, 'utf8')) : {};
    const imported = (text) => [...texts].filter(([name]) => text.includes(`sets.${name.slice(0, -3)} `)).map(([, helper]) => helper);
    const stamp = (clip) => sha(texts.get(home.get(clip)), ...imported(texts.get(home.get(clip))));
    const stale = [...home.keys()].filter((clip) => built[clip] !== stamp(clip));
    if (!stale.length) return;
    console.log(`Building ${stale.length} movements`);
    execFileSync(
      'uv',
      ['run', '--no-project', '--with', 'numpy', '--with', 'numba', 'python3', 'motions/build.py', ...stale],
      // The upstream catalogue step wants both bodies; only the male one is packed.
      { cwd: copy, env: { ...process.env, GOOD: '1', SEX: 'male female' }, stdio: 'inherit' },
    );
    for (const clip of stale) built[clip] = stamp(clip);
    writeFileSync(stamps, JSON.stringify(built, null, 1));
  }

  path(...parts) {
    const found = this.folders.map((folder) => join(folder, ...parts)).find((path) => existsSync(path));
    if (!found) throw new Error(`No ${join(...parts)} in ${this.folders.join(' or ')}`);
    return found;
  }

  /** The header of a clip, and a function that gives its sections as typed arrays. */
  clip(id) {
    const bytes = readFileSync(this.path('clips', `${id}-male.bin`));
    const start = bytes.readUInt32LE(4);
    return this.file(JSON.parse(bytes.toString('utf8', 8, start)), bytes, start);
  }

  /** The same for a body in `rigs` or a machine in `equipment`. */
  pair(folder, name) {
    return this.file(JSON.parse(readFileSync(this.path(folder, `${name}.json`), 'utf8')), readFileSync(this.path(folder, `${name}.bin`)), 0);
  }

  file(header, bytes, start) {
    const read = (key, Type) => {
      const [offset, length] = header.layout[key];
      return new Type(Uint8Array.from(bytes.subarray(start + offset, start + offset + length)).buffer);
    };
    return { header, read };
  }

  /**
   * The triangles of each muscle on the body. A clip only lists its own muscles, so they come from every upstream clip;
   * where two muscles meet, a clip gives the triangles to one of them, so the largest area is the whole one. All bodies
   * have the same triangles.
   */
  zones() {
    const data = this.folders.at(-1);
    const zones = {};
    for (const { id, muscles } of JSON.parse(readFileSync(join(data, 'catalog.json'), 'utf8'))) {
      if (!existsSync(join(data, 'clips', `${id}-male.bin`))) continue;
      const { header, read } = this.clip(id);
      const faces = read('faces', Uint16Array);
      let at = 0;
      header.counts.slice(1).forEach((size, i) => {
        const muscle = muscles[i].name.toLowerCase().replace(/[^a-z]/g, '');
        const area = faces.subarray(at, (at += size / 3));
        if (!(zones[muscle]?.length >= area.length)) zones[muscle] = area;
      });
    }
    return zones;
  }
}
