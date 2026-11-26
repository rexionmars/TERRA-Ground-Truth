//go:build !bindings

package main

import "log"

// moveFormerFoldersAtStart moves the former name's folders when the
// application starts (folders.go). folders_bindings.go is the same function
// for the run that writes the bindings.
func moveFormerFoldersAtStart() {
	for _, err := range moveFormerFolders() {
		log.Print(err)
	}
}
