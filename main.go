/*
Command TERRA-Ground-Truth checks the points of a GeoPackage against current
map imagery.

For each record (a school or a health facility in the CNEFE, for example) it
shows the point on a satellite basemap, opens the same coordinates in Google
Maps, keeps a screenshot of each side and a judgement of what is really at the
point. The GeoPackage is only read. The judgements, their history and the
screenshots live in a project folder of their own.
*/
package main

import (
	"embed"
	"net/http"
	"os"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	// Before the window: the web view opens its storage when it starts.
	moveFormerFoldersAtStart()
	app := NewApp()
	err := wails.Run(&options.App{
		Title:     "TERRA Ground Truth",
		Width:     1480,
		Height:    920,
		MinWidth:  1100,
		MinHeight: 700,
		/*
			The window opens at its largest. Annotating an image beside the
			frame's answers needs the width, and the layout was drawn for it.
			Maximised is the green button's zoom, which keeps the menu bar and
			the Dock in reach; Fullscreen would hide both.
		*/
		WindowStartState: options.Maximised,
		// The page's ground, --p-sunk, drawn before the page is.
		BackgroundColour: &options.RGBA{R: 12, G: 12, B: 11, A: 255},
		/*
			TERRA_GROUND_TRUTH_START_HIDDEN=1 keeps the window off the screen. Under
			wails dev the page is also served at http://localhost:34115 with
			working bindings, so it can be driven from a headless browser while
			someone else is using the machine.
		*/
		StartHidden: os.Getenv("TERRA_GROUND_TRUTH_START_HIDDEN") == "1",
		AssetServer: &assetserver.Options{
			Assets: assets,
			/*
				Screenshots and whole layers are fetched over HTTP rather than
				returned by a bound method, which would carry them to the page as
				strings for the page to parse. Middleware rather than Handler: Handler is
				reached only when Assets misses, and a single-page build answers
				every unknown path with index.html.
			*/
			Middleware: func(next http.Handler) http.Handler {
				return app.imageMiddleware(app.layerMiddleware(next))
			},
		},
		/*
			A file dropped on the window reaches the page as its path. Only an
			element that declares --wails-drop-target receives one: the two
			screenshot slots.
		*/
		DragAndDrop: &options.DragAndDrop{EnableFileDrop: true},
		OnStartup:   app.startup,
		OnShutdown:  app.shutdown,
		Bind:        []interface{}{app},
		Mac: &mac.Options{
			/*
				Hidden, as TERRA's is, so the page draws the window's frame
				itself (frontend/src/components/WindowFrame.tsx). Hidden rather
				than hidden-inset: without the toolbar the traffic lights are
				centred 16 pt down, on the centre line of the 32 pt corner piece
				the frame reaches into the card to hold them.
			*/
			TitleBar:   mac.TitleBarHidden(),
			Appearance: mac.NSAppearanceNameDarkAqua,
			About: &mac.AboutInfo{
				Title:   "TERRA Ground Truth",
				Message: "Checks the points of a GeoPackage against current map imagery",
			},
		},
	})
	if err != nil {
		println("Error:", err.Error())
	}
}
