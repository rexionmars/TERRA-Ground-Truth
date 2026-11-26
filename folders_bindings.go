//go:build bindings

package main

/*
moveFormerFoldersAtStart does nothing here. wails build, wails dev and wails
generate module write the bindings by running this program built with the
bindings tag, on the developer's machine and while the application may be
open; moving its folders then would move them from under it.
*/
func moveFormerFoldersAtStart() {}
