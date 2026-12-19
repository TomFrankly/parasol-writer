import { mount } from 'svelte'
// The stylesheet first, so the first frame is styled.
import './app.css'
import './picture-sources'
import App from './App.svelte'
import { followThemeColor } from './lib/title-bar'
import { followWindowControls } from './lib/window-controls'
import { startTextWidth } from './lib/text-width'
import { startNativeApp } from './lib/native'

startTextWidth()

void startNativeApp()
mount(App, { target: document.getElementById('app')! })
followThemeColor()
followWindowControls()
