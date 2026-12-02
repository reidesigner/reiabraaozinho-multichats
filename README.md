# 👑 ReiAbraaozinho MultiChats (Twitch + Kick + TikTok + YouTube)

Aplicativo **Ultra-Leve**, **100% Portátil** e unificado para streamers que transmitem simultaneamente na **Twitch**, **Kick**, **TikTok** e **YouTube** **SEM PRECISAR DE LOGIN**!

Inspirado na identidade visual e arte oficial de **ReiAbraaozinho** (Cores: Vermelho Carmim Sangue + Verde Neon Tóxico + Estilo Streetwear/Graffiti).

---

## ⚡ Principais Vantagens

1. 🪶 **Ultra-Leve (Zero Lag nos Jogos):**
   - Consumo de menos de 0.5% de CPU e ~50MB de memória RAM.
   - Aceleração por hardware direta na GPU para não roubar FPS no seu **GTA RP, CS2, Valorant, Fortnite** ou emulador.
2. 🎮 **Chat Transparente no Jogo (Tela Única):**
   - Jogue em monitor único vendo as mensagens de todas as lives ao mesmo tempo.
   - Atalho **`F9`**: Trava o chat e faz o mouse atravessar (*click-through*), para você atirar e jogar sem clicar no chat sem querer.
3. 🌐 **100% Aberto para Qualquer Streamer (Passe para seus amigos!):**
   - O app **funciona para qualquer pessoa** que baixar!
   - Ninguém precisa de login nem chave de API: basta digitar o nome do próprio canal na Twitch, Kick ou TikTok no painel e salvar.
4. 🎥 **Integração Total com OBS Studio:**
   - Link de fonte de navegador pronto (`http://localhost:3333/overlay.html`).
5. ➕ **Alerta de Novo Seguidor no TikTok:**
   - Exibe quem começou a seguir sua live no overlay e pode anunciar o evento por som e voz.
   - Use o botão **Novo Seguidor** no painel para testar o alerta sem estar ao vivo.

---

## 🚀 Como Iniciar

- **Execução Rápida:** Dê dois cliques em [INICIAR_APP.bat](file:///c:/Users/rei/Downloads/chat/INICIAR_APP.bat) ou [INICIAR_CHAT_PORTABLE.bat](file:///c:/Users/rei/Downloads/chat/INICIAR_CHAT_PORTABLE.bat).
- **OBS Studio:** Adicione fonte de Navegador com URL `http://localhost:3333/overlay.html`.
- **Painel de Controle:** Acesse pelo botão "Painel" ou no navegador em `http://localhost:3333`.

---

## 🎮 Controles no Jogo

- **Mover:** Arraste pela barra superior.
- **Travar / Atravessar Mouse:** Pressione **`F9`**.
- **Destravar para reposicionar:** Pressione **`F9`** novamente.

---

## 🔄 Como Lançar Atualizações Automáticas para seus Usuários

1. Dê dois cliques em [PUBLICAR_ATUALIZACAO.bat](file:///c:/Users/rei/Downloads/chat/PUBLICAR_ATUALIZACAO.bat).
2. Digite a nova versão (ex: `1.0.1`).
3. O script recompila tudo e gera os arquivos na pasta [dist](file:///c:/Users/rei/Downloads/chat/dist/).
4. No GitHub, crie uma **Release** com a tag `v1.0.1` e anexe os arquivos da pasta `dist`.
5. **Pronto!** Todos os streamers com o app instalado ou portátil receberão o aviso e atualizarão automaticamente!


## Atualizacoes e confiabilidade

A partir da v1.0.16 o Radar Anti-Metagaming foi removido. O programa verifica e baixa atualizacoes ao abrir e a cada 15 minutos, e instala ao fechar.

O TikTok informa no painel se esta aguardando comentarios ou recebendo mensagens. O processamento isola eventos malformados, aceita comentarios sem campos opcionais e nao descarta mensagens por diferenca de relogio. Uma conexao sem dados por 90 segundos e refeita automaticamente.

## Publicação de releases

Configure `GH_TOKEN` ou `GITHUB_TOKEN` no ambiente antes de executar `node upload_to_github.js`. Nunca grave tokens no código. O arquivo `config.json` contém preferências locais e é criado pelo aplicativo.
