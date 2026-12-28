import './ui-pack/game-ui-base.css';
import './styles.css';
import './ui-pack/theme.css';
import './ui-pack/adapter.css';
import { RagdollSoccerApp } from './ui/app';

const root = document.getElementById('app');
if (!root) {
  throw new Error('Missing #app root container');
}

new RagdollSoccerApp(root);
