import { mount } from 'svelte'
// The stylesheet first, so the first frame is styled.
import './app.css'
import './picture-sources'
import App from './App.svelte'
import { followThemeColor } from './lib/title-bar'

mount(App, { target: document.getElementById('app')! })
followThemeColor()
