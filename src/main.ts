import './style.css';
import { GameEngine } from './engine/GameEngine';
import { UIManager } from './ui/UIManager';

const gameContainer = document.getElementById('game-container');

if (!gameContainer) {
  throw new Error('Missing #game-container element');
}

const engine = new GameEngine(gameContainer);
const ui = new UIManager(engine);

engine.setListeners({
  onTick: (snapshot) => ui.updateHUD(snapshot),
  onGameEnd: (result) => ui.showResults(result),
  onEvent: (event) => ui.handleGameEvent(event),
});
