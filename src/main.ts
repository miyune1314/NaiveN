import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import { installPlugin } from './core/plugin'
import { exampleStatPlugin } from './plugins/example-stat'

installPlugin(exampleStatPlugin)

createApp(App).mount('#app')
