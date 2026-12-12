"use client"

import { useState } from "react"
import { EyeIcon, EyeOffIcon, LockIcon } from "lucide-react"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"

export function PasswordField({ id, name, autoComplete, placeholder }: { id: string; name: string; autoComplete: string; placeholder?: string }) {
  const [show, setShow] = useState(false)
  return (
    <InputGroup>
      <InputGroupAddon>
        <LockIcon className="size-4 text-muted-foreground" />
      </InputGroupAddon>
      <InputGroupInput id={id} name={name} type={show ? "text" : "password"} autoComplete={autoComplete} placeholder={placeholder} required />
      <InputGroupAddon align="inline-end">
        <InputGroupButton size="icon-xs" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow((s) => !s)}>
          {show ? <EyeOffIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}
