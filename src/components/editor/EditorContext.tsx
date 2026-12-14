"use client";

import { createContext, useContext } from "react";

interface EditorContextValue {
  catalogueId: string;
  /** Marks a rich-text editor as being in raw HTML mode. */
  setRawEditing: (editorId: string, editing: boolean) => void;
  /** True while any rich-text editor is showing its raw HTML textarea. */
  isRawEditing: boolean;
}

const noopSetRawEditing = () => {};

export const EditorContext = createContext<EditorContextValue>({
  catalogueId: "",
  setRawEditing: noopSetRawEditing,
  isRawEditing: false,
});

export function useEditorContext() {
  return useContext(EditorContext);
}
