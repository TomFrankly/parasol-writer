/**
 * What Parasol Writer is built from, for Settings › About: one row per thing, each in a group
 * (Packages, Themes, Fonts, Media) with its license and, where there is one, a link to its source.
 * The npm packages come from packages.json (written by `npm run notices`, with the notices, so the
 * two always agree); the rest are listed here, as THIRD-PARTY-NOTICES.md names them.
 */
import packages from './packages.json'

export type CreditType = 'packages' | 'themes' | 'fonts' | 'media'
export type Credit = { name: string; type: CreditType; what: string; license: string; version?: string; link?: string }

/** The groups, in the order the list shows them. */
export const CREDIT_TYPES: { id: CreditType; label: string }[] = [
	{ id: 'packages', label: 'Packages' },
	{ id: 'themes', label: 'Themes' },
	{ id: 'fonts', label: 'Fonts' },
	{ id: 'media', label: 'Media' },
]

/** A copyright line without its email address (an author's, from the package's license). */
const plain = (s: string) => s.replace(/\s*<[^>]*@[^>]*>/g, '').replace(/\s*\([^)]*@[^)]*\)/g, '')

const OWN: Credit[] = [
	{ name: 'Parasol UI', type: 'packages', what: 'The interface: components, themes and editor', license: 'MIT', link: 'https://github.com/TomFrankly/parasolui' },
	{ name: 'SCOWL', type: 'packages', what: 'English spelling dictionaries, by Kevin Atkinson', license: 'MIT-like', link: 'http://wordlist.aspell.net' },

	{ name: 'GitHub', type: 'themes', what: 'Syntax colors from GitHub’s Primer', license: 'MIT', link: 'https://primer.style/primitives' },
	{ name: 'One', type: 'themes', what: 'Syntax colors from Atom’s One Light and One Dark', license: 'MIT', link: 'https://github.com/atom/atom/tree/master/packages/one-dark-syntax' },
	{ name: 'Dracula', type: 'themes', what: 'Syntax colors from Dracula and Alucard', license: 'MIT', link: 'https://draculatheme.com' },
	{ name: 'Solarized', type: 'themes', what: 'Syntax colors, by Ethan Schoonover', license: 'MIT', link: 'https://ethanschoonover.com/solarized/' },
	{ name: 'Catppuccin', type: 'themes', what: 'Syntax colors from Latte and Mocha', license: 'MIT', link: 'https://catppuccin.com' },
	{ name: 'Gruvbox', type: 'themes', what: 'Syntax colors, by Pavel Pertsev', license: 'MIT', link: 'https://github.com/morhetz/gruvbox' },
	{ name: 'Tokyo Night', type: 'themes', what: 'Syntax colors, by enkia', license: 'MIT', link: 'https://github.com/enkia/tokyo-night-vscode-theme' },
	{ name: 'Rosé Pine', type: 'themes', what: 'Syntax colors from Dawn and Moon', license: 'MIT', link: 'https://rosepinetheme.com' },

	{ name: 'Geist', type: 'fonts', what: 'By the Geist Project Authors', license: 'OFL-1.1', link: 'https://github.com/vercel/geist-font' },
	{ name: 'IM Fell English', type: 'fonts', what: 'By Igino Marini', license: 'OFL-1.1', link: 'https://iginomarini.com/fell/' },
	{ name: 'Nebula Sans', type: 'fonts', what: 'By Nebula, based on Adobe’s Source Sans', license: 'OFL-1.1', link: 'https://nebulasans.com' },

	// Paper Mode's paintings (the kit's parasol/ui/assets/paper) and the Writing Timer's sounds (public/sounds/CREDITS.md).
	{ name: 'A Marine', type: 'media', what: 'Paper Mode painting, by George Inness (c. 1874–75), Art Institute of Chicago', license: 'Public domain', link: 'https://commons.wikimedia.org/wiki/File:George_Inness_-_A_Marine_-_1913.90_-_Art_Institute_of_Chicago.jpg' },
	{ name: 'Im Karwendelgebiet', type: 'media', what: 'Paper Mode painting, by Carl O’Lynch of Town', license: 'Public domain', link: 'https://commons.wikimedia.org/wiki/File:Carl_O’Lynch_of_Town_Im_Karwendelgebiet.jpg' },
	{ name: 'Coastal Scene with Criccieth Castle', type: 'media', what: 'Paper Mode painting, by William Joseph King (1892), Birmingham Museums', license: 'Public domain', link: 'https://shop.birminghammuseums.org.uk/products/pod1034069' },
	{ name: 'Landscape with Sunset', type: 'media', what: 'Paper Mode image, a Prang print after Louis Douzette (1874), Boston Public Library', license: 'Public domain', link: 'https://commons.wikimedia.org/wiki/File:Landscape_with_Sunset_by_Boston_Public_Library.jpg' },
	{ name: 'Little Devil’s Bridge', type: 'media', what: 'Paper Mode image, Frank Short’s mezzotint after J. M. W. Turner (1886), Cleveland Museum of Art', license: 'Public domain', link: 'https://commons.wikimedia.org/wiki/File:Frank_Short_-_Little_Devil%27s_Bridge_-_2010.577_-_Cleveland_Museum_of_Art.jpg' },
	{ name: 'Starry Night', type: 'media', what: 'Paper Mode painting, by Jean-François Millet (c. 1850–65), Yale University Art Gallery', license: 'Public domain', link: 'https://artgallery.yale.edu/collections/objects/52945' },
	{ name: 'View near Jessup’s Landing', type: 'media', what: 'Paper Mode image, by John Hill after William Guy Wall (1821), National Gallery of Art', license: 'Public domain', link: 'https://commons.wikimedia.org/wiki/File:John_Hill,_after_William_Guy_Wall,_View_near_Jessup%27s_Landing,_1821,_NGA_48237.jpg' },
	{ name: 'Clock ticking', type: 'media', what: 'Writing Timer sound, by natalie (pdsounds.org)', license: 'Public domain', link: 'https://commons.wikimedia.org/wiki/File:Clock_ticking.ogg' },
	{ name: 'Gong or bell vibrant', type: 'media', what: 'Writing Timer sound (pdsounds.org)', license: 'CC0', link: 'https://commons.wikimedia.org/wiki/File:Gong_or_bell_vibrant_(short).ogg' },
]

/** Everything, the npm packages after Parasol UI and SCOWL. */
export const CREDITS: Credit[] = [
	...OWN,
	...packages.map((p): Credit => ({ name: p.name, type: 'packages', what: p.copyright ? plain(p.copyright) : '', license: p.license, version: p.version, link: p.link || undefined })),
]
