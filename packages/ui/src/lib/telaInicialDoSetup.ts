import type { TelaDoSetup } from "../screens/gate/Setup.js"

/**
 * The first screen of `Setup` (1.4.16 F10a). A device with no vault, opened
 * with a valid invite (a community invite, long or short, an invite link of
 * 1.4.11, or a friend link that reads), starts on "Criar conta": the person
 * came to join, and "Welcome" was one more tap. Without an invite, nothing
 * changes. A screen chosen elsewhere (the account file, after "This device left
 * the account") wins.
 */
export function telaInicialDoSetup(
  tela: TelaDoSetup,
  pagina: {
    conviteAEspera: unknown
    conviteCurtoAEspera: string | null
    ligacaoAEspera: string | null
    amigoAEspera: string | null
    amigoInvalido: boolean
  },
): TelaDoSetup {
  if (tela !== "entrada") return tela
  const comConvite =
    pagina.conviteAEspera !== null ||
    pagina.conviteCurtoAEspera !== null ||
    pagina.ligacaoAEspera !== null ||
    (pagina.amigoAEspera !== null && !pagina.amigoInvalido)
  return comConvite ? "criar" : tela
}
