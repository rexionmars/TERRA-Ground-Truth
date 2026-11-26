import { useEffect, useState } from "react"
import { api, errorText } from "@/lib/api"
import type { ProjectState } from "@/lib/types"
import { AccountDialog } from "@/components/AccountDialog"
import { AccountProvider, useAccount } from "@/components/AccountProvider"
import { ProfileDialog } from "@/components/ProfileDialog"
import { Toast } from "@/components/ui"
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

function Pages() {
  const [project, setProject] = useState<ProjectState | null>(null)
  const [checked, setChecked] = useState(false)
  const [openError, setOpenError] = useState("")
  const { view } = useAccount()

  // A reload of the page (in development) finds the project Go still holds.
  useEffect(() => {
    api
      .currentProject()
      .then(setProject)
      .catch(() => setProject(null))
      .finally(() => setChecked(true))
  }, [])

  if (!checked) return null
  const close = () => {
    void api.closeProject().then(() => setProject(null))
  }
  // A project chosen from the profile, in place of the one open.
  const openFromProfile = (dir: string) => {
    setOpenError("")
    api
      .openProject(dir)
      .then(setProject)
      .catch((e: unknown) => setOpenError(errorText(e)))
  }

  let page
  if (!project) page = <StartPage onOpen={setProject} />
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
  return (
    <>
      {page}
      {(view === "sign-in" || view === "register") && <AccountDialog mode={view} />}
      {view === "profile" && <ProfileDialog onOpenProject={openFromProfile} />}
      {openError && (
        <div className="pointer-events-none fixed right-4 bottom-4 z-40 flex flex-col items-end gap-2.5">
          <div className="pointer-events-auto">
            <Toast tone="error" text={openError} onDismiss={() => setOpenError("")} />
          </div>
        </div>
      )}
    </>
  )
}
