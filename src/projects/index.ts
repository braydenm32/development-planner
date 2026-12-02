/**
 * Projects: several projects saved in this browser and opened from the Projects home.
 * The app shows <ProjectsHome /> at #/projects, on a page of its own, and reads useProjects()
 * for the current project and for opening, creating and saving.
 */
// (The home itself, ./ProjectsHome, is fetched when it is first shown: src/App.tsx.)
export { useProjects, useProjectsState, useProjectSite, projectActions, projectsNow, registerRecordKind, ensureProjects, flushPlan, type ProjectPrefs, type OpenProject, type ProjectsState } from './session'
// Undo and Redo are kept with each project: loading this module starts it.
export { flushHistory, HISTORY_KIND } from './undoHistory'
export { createLocalProjectStore, type LocalProjectStore } from './localStore'
export { createMemoryProjectStore } from './memoryStore'
export { withWriteQueue, type QueuedProjectStore } from './queue'
export type { ProjectStore, ProjectMeta, ProjectChange, ProjectRecords, ProjectNumbers, ProjectThumbnail, MetaPatch, NewProject, RecordKind } from './types'
