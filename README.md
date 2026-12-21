# Zapwhat 3 — celular de RPG para o Owlbear Rodeo

## 1. Criar o banco (Supabase, grátis)

1. Entre em https://supabase.com e crie um projeto novo.
2. No menu, abra **SQL Editor → New query**, cole o conteúdo de `supabase.sql` e clique em **Run**.
3. Vá em **Project Settings → API** e copie:
   - **Project URL**
   - **anon public key**
4. Abra o arquivo `config.js` e cole os dois valores no lugar do texto `COLE_AQUI...`.

> Atualizações do banco: rode também o `supabase_update_2.sql` (contatos e hora do mundo nas mensagens).

> Se você já tinha rodado o `supabase.sql` antes da versão com Notas e Jogos, rode só o `supabase_update_1.sql` (ele cria as tabelas novas).

## 2. Hospedar no GitHub Pages

1. Crie um repositório público no GitHub (ex.: `zapwhat3`).
2. Envie todos estes arquivos para a raiz do repositório (botão **Add file → Upload files**).
3. Em **Settings → Pages**, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`. Salve.
4. Em 1–2 minutos o site fica em `https://SEU-USUARIO.github.io/zapwhat3/`.

## 3. Instalar no Owlbear Rodeo

1. No Owlbear, clique no seu perfil → **Add Extension**.
2. Cole: `https://SEU-USUARIO.github.io/zapwhat3/manifest.json`
3. Os players precisam adicionar a mesma extensão (mesmo link) uma vez.

Se o ícone ou a tela não carregarem, edite o `manifest.json` e troque `icon.svg` e `index.html` pelos links completos (ex.: `https://SEU-USUARIO.github.io/zapwhat3/index.html`).

## Como usar

**Mestre**
- Abra o ícone do celular → **⚙ Painel**.
- **＋ NPC**: nome + foto (link ou biblioteca do Owlbear). O número é gerado sozinho.
- **＋ Celular de player**: escolha o jogador da sala. O número aparece na lista; passe ele para o player.
- No seletor do topo você escolhe qual celular está vendo. Em celular de NPC você manda mensagens como o NPC. Em celular de player você só lê.
- **⤓** (no Painel) exporta todas as conversas em `.txt`.

**Players**
- Se o mestre associou o celular ao seu nome, já entra direto. Senão, digite o número do seu celular uma vez.
- **Zapwhat 3 → ＋ Conversa**: digite o número de alguém. **👥 Grupo**: nome + números (pode incluir NPCs).
- **Ajustes**: troca o papel de parede (cores ou link de imagem).
- **⤓** dentro da conversa exporta aquela conversa em `.txt`.

**Contatos**
- Quando um player recebe mensagem de um número que não salvou, aparece "Desconhecido · número". Ele toca no campo no topo da conversa, digita um nome e salva. Também dá para renomear (✎), ou gerenciar tudo no app **Contatos**.
- NPCs sempre veem os nomes reais. Quando você (mestre) abre o celular de um player, vê o que ele vê e o nome real aparece junto, em "real: ...".

**Relógio do mundo**
- Fica fixo no topo do mapa para todos. Só o mestre vê o botão ⚙ para mudar data, hora e velocidade (parado, tempo real, acelerado).
- O mesmo relógio aparece nos celulares (barra de status, tela inicial, app Relógio, app Calendário) e nas mensagens, que ficam marcadas com a hora do mundo. O mestre também controla a hora pelo app Relógio, dentro do celular.
- Depois de atualizar a extensão, remova e adicione de novo no Owlbear, porque o manifest mudou.

**Avisos e melhorias da v1.2**
- Com o celular fechado, chega um aviso no Owlbear e um número no ícone quando alguém escreve (para o mestre, quando escrevem para um NPC).
- O celular reabre na tela onde você parou (conversa, nota etc.).
- Exportar agora abre uma tela com o texto, com botões **Baixar** e **Copiar** (o download às vezes é bloqueado dentro do Owlbear).
- Um player não consegue mais "roubar" o número de outro: se o número já é de alguém, o mestre precisa liberar (Editar → trocar o jogador).
- No seletor do mestre aparece "N nova(s)" nos NPCs com mensagens não lidas.

**Outros apps:** Calculadora, Relógio (com cronômetro), Calendário e Lanterna.

**Notas e Jogos**
- **Notas**: cada celular tem as suas, salvas sozinhas. O mestre lê as notas dos players (somente leitura) e escreve nas dos NPCs.
- **Jogos**: Cobrinha, Caça-Toupeira e Voa Passarinho. O melhor resultado de cada um vai para o placar.
- **Placar do mestre**: em Jogos → 🏆, o mestre escolhe um celular (ex.: um NPC), digita os pontos e ele entra no placar sem jogar. Dá para editar (✎) ou apagar (🗑) qualquer linha.

## Limitações conhecidas

- Não há login: quem souber o endereço do banco poderia ler as mensagens. Para um jogo entre amigos é ok.
- O celular de cada player só mostra as conversas dele, mas isso é feito no app, não é segurança de verdade.
- O contador de notificações no ícone só atualiza enquanto o celular está aberto.
