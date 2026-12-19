// The project menu's groups, each under a small heading (SHARE-5), by the ids of its rows in
// src/nav/menu.ts. Privacy and Terms are not rows: the About page links both. On a phone, Help's
// rows (./helpRows.ts) are a group of their own above About, as there is no area rail to hold them.

export interface MenuGroup {
  heading: string
  ids: readonly string[]
}

export const PROJECT_MENU_GROUPS: readonly MenuGroup[] = [
  { heading: 'Projects', ids: ['all-projects', 'new-project', 'open-example'] },
  { heading: 'This project', ids: ['project-name', 'survey-file', 'save-state', 'cloud'] },
  { heading: 'Files', ids: ['save-project', 'open-file'] },
  { heading: 'About', ids: ['about', 'accuracy', 'install-app', 'check-updates'] },
]

/** Project menu entries that ⌘K finds but the menu shows as part of another row (the About page's links). */
export const FOLDED_INTO_ABOUT: readonly string[] = ['privacy', 'terms']
