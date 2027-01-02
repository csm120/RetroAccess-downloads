// Finds a running NES game inside the emulator's memory and gives each part of it a name.
// The emulator has the whole cartridge in memory, and a table that says where each 2 KB page of the NES's address space is.
// Finding that table through the cartridge means no position is assumed, so a rebuilt emulator should still work.
// It only reads. Nothing here writes to the game.
const Nes = (() => {
  const PAGES = 32, LAST_BANK_PAGE = 24;
  // The emulator keeps the sprites just after the screen (2048 bytes), the palette (32) and padding.
  const SPRITES = 0x830, USUAL_RAM = -416496;

  function findAll(heap, bytes) {
    const out = [];
    for (let i = heap.indexOf(bytes[0]); i !== -1; i = heap.indexOf(bytes[0], i + 1)) {
      if (bytes.every((b, k) => heap[i + k] === b)) out.push(i);
    }
    return out;
  }

  // The NES's own 2 KB is not in the table. The game builds its sprites there, at $0200, and the picture chip gets a copy
  // once a frame, so the same 256 bytes are in both places. Look where it has always been first, then everywhere.
  function findRam(heap, base) {
    const live = heap.slice(base + SPRITES, base + SPRITES + 256);
    if (live.every(b => b === live[0] || b >= 0xEF)) return -1;
    const same = at => at >= 0 && live.every((b, k) => heap[at + k] === b);
    if (same(base + USUAL_RAM + 0x200)) return base + USUAL_RAM;
    // Search for the most varied 16 bytes. The first ones can be empty, and most of the memory is empty too.
    let from = 0, most = 0;
    for (let i = 0; i <= 240; i += 4) {
      const kinds = live[i] && live[i] < 0xEF ? new Set(live.subarray(i, i + 16)).size : 0;
      if (kinds > most) { most = kinds; from = i; }
    }
    if (most < 4) return -1;
    const others = findAll(heap, live.subarray(from, from + 16)).map(i => i - from).filter(i => i !== base + SPRITES && same(i));
    return others.length === 1 ? others[0] - 0x200 : -1;
  }
  // Is the game's memory still the one that feeds the sprites on the screen? Not at every look: the game changes its copy between frames.
  function inStep(heap, base, at) {
    for (let i = 0; i < 256; i++) if (heap[at.ram + 0x200 + i] !== heap[base + SPRITES + i]) return false;
    return true;
  }

  // base: where the screen is. mark: { bytes, at, size }, a run of bytes that is in the cartridge once, where it is,
  // and how big the cartridge is. Returns { prg, ram, sram }, or null while the game is loading or has no sprites up.
  function connect(heap, base, mark) {
    const ram = findRam(heap, base);
    if (ram < 0) return null;
    const words = new Uint32Array(heap.buffer, 0, heap.length >> 2);
    for (const prg of findAll(heap, mark.bytes).map(i => i - mark.at).filter(at => at >= 0)) {
      // The last 16 KB of the cartridge is always at $C000. Table entries are where the page is, less its address.
      const fixed = prg + mark.size - 0x4000 - 0xC000;
      for (let i = words.indexOf(fixed); i !== -1; i = words.indexOf(fixed, i + 1)) {
        const table = i - LAST_BANK_PAGE;
        if (table < 0 || table + PAGES > words.length) continue;
        let good = words[table + 12] > 0;
        for (let p = LAST_BANK_PAGE; p < PAGES; p++) good = good && words[table + p] === fixed;
        for (let p = 13; p < 16; p++) good = good && words[table + p] === words[table + 12];
        const sram = words[table + 12] + 0x6000;
        if (good && sram + 0x2000 <= heap.length) return { prg, ram, sram };
      }
    }
    return null;
  }

  // Where things are now. Made again for each look, because the emulator can move its memory when it grows.
  // at: from connect, or null to have only the screen and sprites.
  function view(heap, base, at) {
    const picture = { screen: heap.subarray(base, base + 0x800), sprites: heap.subarray(base + SPRITES, base + SPRITES + 256) };
    return !at ? picture : {
      ...picture,
      ram: heap.subarray(at.ram, at.ram + 0x800),
      sram: heap.subarray(at.sram, at.sram + 0x2000), // $6000 to $7FFF, so $6100 is sram[0x100]
      rom: (bank, address) => heap.subarray(at.prg + bank * 0x4000 + (address & 0x3FFF), at.prg + (bank + 1) * 0x4000)
    };
  }

  return { connect, view, inStep };
})();
if (typeof module !== 'undefined') module.exports = Nes;
