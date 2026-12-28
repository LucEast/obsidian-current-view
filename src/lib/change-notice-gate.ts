import { normalizeFrontmatterMode, type ViewMode } from "./view-mode";

/**
 * Limits the "view mode changed" notice to one per file visit. A new notice is
 * allowed once the file is left or the frontmatter view mode actually changes.
 */
export class ChangeNoticeGate {
  private path: string | null = null;
  private mode: ViewMode | null = null;
  private notified = false;

  /** Call when a file becomes active. */
  visit(path: string | null) {
    if (path === this.path) return;
    this.path = path;
    this.mode = null;
    this.notified = false;
  }

  /** Call on every metadata change, even if no notice is needed. */
  observe(path: string, frontmatterValue: unknown) {
    this.visit(path);
    const mode = normalizeFrontmatterMode(frontmatterValue);
    if (mode === this.mode) return;
    this.mode = mode;
    this.notified = false;
  }

  /** Returns true if a notice may be shown now, and marks it as shown. */
  tryNotify(): boolean {
    if (this.notified) return false;
    this.notified = true;
    return true;
  }
}
