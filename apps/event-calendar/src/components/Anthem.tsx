import { useEffect, useRef } from 'react';
import anthem from '../assets/agt-anthem-instrumental.mp3';

/** Plays the anthem, over and over, while it is on the page. A browser may want a click or a key before it plays anything. */
export function Anthem() {
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const player = audio.current!;
    player.volume = 0.4;
    const play = () => { player.play().then(stopWaiting, () => undefined); };
    const stopWaiting = () => ['pointerdown', 'keydown'].forEach((type) => window.removeEventListener(type, play));
    ['pointerdown', 'keydown'].forEach((type) => window.addEventListener(type, play));
    play();
    return () => { stopWaiting(); player.pause(); };
  }, []);
  return <audio ref={audio} src={anthem} loop preload="none" />;
}
