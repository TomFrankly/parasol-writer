import { describe, expect, it } from "vitest";
import { FIRST, Workspaces, workspaceKey } from "./workspaces.svelte";

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

describe("workspaces", () => {
  it("starts with My Notes, the workspace everything opened before belongs to", () => {
    const w = new Workspaces(memory());
    expect(w.list).toEqual([{ id: FIRST, name: "My Notes", kind: "markdown" }]);
    expect(w.current).toBe(FIRST);
  });

  it("adds, chooses and keeps them across windows", () => {
    const s = memory();
    const w = new Workspaces(s);
    const work = w.add("Work", "markdown");
    expect(w.current).toBe(FIRST);
    w.choose(work.id);
    const again = new Workspaces(s);
    expect(again.list.map((x) => x.name)).toEqual(["My Notes", "Work"]);
    expect(again.current).toBe(work.id);
    expect(again.info.name).toBe("Work");
  });

  it("gives a taken name a number", () => {
    const w = new Workspaces(memory());
    expect(w.add("my notes", "markdown").name).toBe("my notes 2");
    expect(w.add("  ", "markdown").name).toBe("New Workspace");
    expect(w.add("New Workspace", "markdown").name).toBe("New Workspace 2");
  });

  it("renames, and never to nothing", () => {
    const w = new Workspaces(memory());
    w.rename(FIRST, "  Home ");
    expect(w.info.name).toBe("Home");
    w.rename(FIRST, " ");
    expect(w.info.name).toBe("Home");
  });

  it("removes one, never the last, and moves off the one removed", () => {
    const w = new Workspaces(memory());
    w.remove(FIRST);
    expect(w.list).toHaveLength(1);
    const work = w.add("Work", "markdown");
    w.choose(work.id);
    w.remove(work.id);
    expect(w.list.map((x) => x.id)).toEqual([FIRST]);
    expect(w.current).toBe(FIRST);
  });

  it("reads a broken or unknown saved list as the first one", () => {
    const s = memory();
    s.setItem("parasol-writer:workspaces", "{nope");
    expect(new Workspaces(s).current).toBe(FIRST);
    s.setItem(
      "parasol-writer:workspaces",
      JSON.stringify({
        current: "gone",
        list: [
          { id: "a", name: "A", kind: "markdown" },
          { id: "b", name: "B", kind: "other" },
        ],
      }),
    );
    const w = new Workspaces(s);
    expect(w.list.map((x) => x.id)).toEqual(["a"]);
    expect(w.current).toBe("a");
  });

  it("keeps the first workspace on the keys used before workspaces", () => {
    expect(workspaceKey("tabs", FIRST)).toBe("tabs");
    expect(workspaceKey("tabs", "abc")).toBe("tabs@abc");
  });
});
