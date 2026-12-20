// [wp3] Context carrying the stage's TransformEngine to layer views.
import { createContext } from "react";
import type { TransformEngine } from "./engine";

export const EngineContext = createContext<TransformEngine | null>(null);
