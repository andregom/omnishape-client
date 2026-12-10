export enum NodeType {
  TASK = 'TASK',
  COMPLETED = 'COMPLETED',
  EVENT = 'EVENT',
  KNOWLEDGE = 'KNOWLEDGE',
  NOTE = 'NOTE',
  DOCUMENT = 'DOCUMENT',
  /** Container: its content is the nodes whose parentId is this node (ADR-004 D2). */
  SPACE = 'SPACE',
}
