import { useEffect, useMemo, useRef, useState } from "react"
import { api, errorText } from "@/lib/api"
import type { ProjectState } from "@/lib/types"
import { AccountProvider } from "@/components/AccountProvider"
import {
  leaveProject,
  NavigationProvider,
  type NavigationValue,
  type Place,
  type SettingsPage,
} from "@/components/Navigation"
import { SettingsScreen } from "@/components/SettingsScreen"
import { cn, Toast } from "@/components/ui"
import { AnnotatePage } from "@/pages/AnnotatePage"
import { StartPage } from "@/pages/StartPage"
import { VideoPage } from "@/pages/VideoPage"

export default function App() {
  return (
    <AccountProvider>
      <Pages />
    </AccountProvider>
  )
}

/*
  THE PLACES ON THE RAIL, as TERRA's: the projects, the open project and
  Settings. The open project's page stays mounted while the reader is at
  another place, so the map, the record and the form are as they were when
  the reader comes back. The projects or Settings are a window of their own
  over it, and the page under them is hidden and inert, so neither a press nor
  a key reaches it.
*/
function Pages() {
  const [project, setProject] = useState<ProjectState | null>(null)
  const [checked, setChecked] = useState(false)
  const [place, setPlace] = useState<Place>("projects")
  const [settingsPage, setSettingsPage] = useState<SettingsPage>("profile")
  const [openError, setOpenError] = useState("")
  const beforeLeave = useRef<(() => Promise<boolean>) | null>(null)

  // A reload of the page (in development) finds the project Go still holds.
  useEffect(() => {
    api
      .currentProject()
      .then((p) => {
        setProject(p)
        setPlace("project")
      })
      .catch(() => setProject(null))
      .finally(() => setChecked(true))
  }, [])

  const nav: NavigationValue = useMemo(
    () => ({
      // With no project open, the projects stand in for it.
      place: !project && place === "project" ? "projects" : place,
      settingsPage,
      project,
      goProjects: () => setPlace("projects"),
      goProject: () => setPlace("project"),
      goSettings: (page?: SettingsPage) => {
        if (page) setSettingsPage(page)
        setPlace("settings")
      },
      beforeLeave,
    }),
    [place, settingsPage, project]
  )

  if (!checked) return null

  // A project opened from wherever it was chosen is the place the reader goes to.
  const opened = (p: ProjectState) => {
    setProject(p)
    setPlace("project")
  }
  const close = () => {
    void api.closeProject().then(() => {
      setProject(null)
      setPlace("projects")
    })
  }
  // A project chosen in Settings, in place of the one open, once that one is left.
  const openFromProfile = (dir: string) => {
    setOpenError("")
    void leaveProject(nav)
      .then(async (ok) => {
        if (!ok) {
          setOpenError(
            "The answer being edited in the open project could not be saved, so the other project was not opened. Go back to the project to see why."
          )
          return
        }
        opened(await api.openProject(dir))
      })
      .catch((e: unknown) => setOpenError(errorText(e)))
  }

  let page
  if (!project) page = <StartPage onOpen={opened} />
  else if (project.info.kind === "video_frames")
    page = (
      <VideoPage
        key={project.info.dir}
        project={project}
        onProjectChange={setProject}
        onClose={close}
      />
    )
  else
    page = (
      <AnnotatePage
        key={project.info.dir}
        project={project}
        onProjectChange={setProject}
        onClose={close}
      />
    )

  const covered = project !== null && nav.place !== "project"
  return (
    <NavigationProvider value={nav}>
      <div className={cn("h-full", covered && "invisible")} inert={covered}>
        {page}
      </div>
      {project && nav.place === "projects" && (
        <div className="fixed inset-0 z-30">
          <StartPage onOpen={opened} previousProject={project} />
        </div>
      )}
      {nav.place === "settings" && <SettingsScreen onOpenProject={openFromProfile} />}
      {openError && (
        <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col items-end gap-2.5">
          <div className="pointer-events-auto">
            <Toast tone="error" text={openError} onDismiss={() => setOpenError("")} />
          </div>
        </div>
      )}
    </NavigationProvider>
  )
}
