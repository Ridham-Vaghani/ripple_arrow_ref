/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { GameScreen } from './components/GameScreen';
import { SHOWCASE_LEVELS } from './game/levels';
import { loadProgress } from './game/storage';
import type { StoredProgress } from './game/types';

export default function App() {
  const [progress, setProgress] = useState<StoredProgress>(() => loadProgress());

  return (
    <GameScreen
      levels={SHOWCASE_LEVELS}
      initialProgress={progress}
      onProgressChange={setProgress}
    />
  );
}
