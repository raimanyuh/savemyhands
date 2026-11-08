"use client";

import { useReducer, useState } from "react";
import { useIsMobile } from "@/lib/use-is-mobile";
import { useToast } from "@/components/ui/toast";
import SingleDrawRecorder from "./SingleDrawRecorder";
import StudRecorder from "./StudRecorder";
import DrawmahaRecorder from "./DrawmahaRecorder";
import Recorder from "./Recorder";
import MobileRecorder from "@/components/mobile/MobileRecorder";
import { recorderDraftForGame, recorderGameOptions, type GameAvailability, type RecorderDraft, type RecorderGame, type RecorderGameNavigation } from "./recorder-games";
import { initialStateFromDefaults, reducer, type RecorderState } from "./engine";

/** Keep the community hand mounted when switching responsive layouts. */
function CommunityRecorder({ initialSetup, ...navigation }: { initialSetup?: RecorderState } & RecorderGameNavigation) {
  const { isMobile } = useIsMobile();
  const [state, dispatch] = useReducer(reducer, initialSetup, (setup) => setup ?? initialStateFromDefaults());
  return isMobile ? <MobileRecorder state={state} dispatch={dispatch} {...navigation} /> : <Recorder state={state} dispatch={dispatch} {...navigation} />;
}

export default function RecorderShell(availability: GameAvailability) {
  const toast = useToast();
  const [active, setActive] = useState<RecorderDraft | null>(null);
  const gameOptions = recorderGameOptions(availability);
  const onSelectGame = (game: RecorderGame, setup: RecorderState) => {
    if (!gameOptions.some((option) => option.value === game)) return;
    try { setActive(recorderDraftForGame(game, setup)); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not change game."); }
  };
  const navigation = { gameOptions, onSelectGame, initialSetupOpen: active !== null };
  if (active?.family === "draw") return <SingleDrawRecorder initialDraft={active.draft} {...navigation} />;
  if (active?.family === "stud") return <StudRecorder initialDraft={active.draft} {...navigation} />;
  if (active?.family === "drawmaha") return <DrawmahaRecorder initialDraft={active.draft} {...navigation} />;
  const initialSetup = active?.family === "community" ? active.state : undefined;
  return <CommunityRecorder initialSetup={initialSetup} {...navigation} />;
}
