import { Composition } from 'remotion';
import { Film } from './Film';
import timeline from './timeline.json';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="BankSphere"
      component={Film}
      durationInFrames={timeline.total}
      fps={timeline.fps}
      width={timeline.width}
      height={timeline.height}
    />
  );
};
