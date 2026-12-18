import { useEffect, useMemo, useState } from 'react';
import { saveCurrentMapState } from '../../services/siteStateService';
import { MiniMap } from './RoomManager';

const STORAGE_KEY = 'ifm-admin-map-elements';

const PRESETS = {
  quadrado: [320, 320],
  horizontal: [440, 250],
  vertical: [250, 420],
};

function normalizarNome(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function numeroValido(valor, minimo, maximo) {
  const numero = Number(valor);
  return Number.isFinite(numero) && numero >= minimo && numero <= maximo;
}


function PopupCreator({ role, onCancel, initialData = null, onSave = null, onDraftChange = null, onReset = null, onDelete = null, resetSignal = 0 }) {
  const [nome, setNome] = useState(initialData?.nome || '');
  const [andar, setAndar] = useState(initialData?.andar || 'terreo');
  const [x, setX] = useState(String(initialData?.x ?? '50'));
  const [y, setY] = useState(String(initialData?.y ?? '50'));
  const [botaoLargura, setBotaoLargura] = useState(String(initialData?.botaoLargura ?? '8'));
  const [botaoAltura, setBotaoAltura] = useState(String(initialData?.botaoAltura ?? '6'));
  const [formato, setFormato] = useState(initialData ? (initialData.formato || 'personalizado') : 'quadrado');
  const [largura, setLargura] = useState(String(initialData?.largura ?? '320'));
  const [altura, setAltura] = useState(String(initialData?.altura ?? '320'));
  const [scaleX, setScaleX] = useState(String(initialData?.scaleX ?? 1));
  const [scaleY, setScaleY] = useState(String(initialData?.scaleY ?? 1));
  const [anchor, setAnchor] = useState(initialData?.anchor || 'center center');
  const [mensagem, setMensagem] = useState('');
  const [erro, setErro] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [fonteMapa, setFonteMapa] = useState({});

  // Reúne as fontes dos dois andares, seguindo o mesmo procedimento usado
  // pelo editor de salas. A página principal não contém os dados do 1º andar.
  useEffect(() => {
    const principalIframe = document.getElementById('legacy-site-frame');
    if (!principalIframe) return undefined;

    let encerrado = false;
    let tentativas = 0;
    let temporizador = null;
    const auxiliar = document.createElement('iframe');
    auxiliar.title = 'Fonte auxiliar dos dados do primeiro andar';
    auxiliar.setAttribute('aria-hidden', 'true');
    auxiliar.tabIndex = -1;
    auxiliar.style.cssText = 'position:fixed;left:-10000px;top:0;width:1200px;height:900px;border:0;visibility:hidden;pointer-events:none';

    function carregarFonte() {
      if (encerrado) return;
      const principal = principalIframe.contentWindow?.IFMAdminSource;
      const primeiro = auxiliar.contentWindow?.IFMAdminSource;
      if (principal) setFonteMapa(principal);

      if (principal && primeiro?.salasPrimeiroAndar) {
        setFonteMapa({
          ...principal,
          salasPrimeiroAndar: primeiro.salasPrimeiroAndar,
          botoesPrimeiroAndar: primeiro.botoesPrimeiroAndar || [],
          paredesPrimeiroAndar: primeiro.paredesPrimeiroAndar || principal.paredesPrimeiroAndar || [],
        });
        if (temporizador) window.clearInterval(temporizador);
        temporizador = null;
        return;
      }

      tentativas += 1;
      if (tentativas >= 50 && temporizador) {
        window.clearInterval(temporizador);
        temporizador = null;
      }
    }

    document.body.appendChild(auxiliar);
    auxiliar.src = new URL('primeiro_andar.html', principalIframe.src).href;
    auxiliar.addEventListener('load', carregarFonte);
    temporizador = window.setInterval(carregarFonte, 100);
    carregarFonte();

    return () => {
      encerrado = true;
      if (temporizador) window.clearInterval(temporizador);
      auxiliar.removeEventListener('load', carregarFonte);
      auxiliar.remove();
    };
  }, []);

  useEffect(() => {
    if (!onDraftChange) return;
    onDraftChange({
      ...initialData,
      nome, andar, x, y, botaoLargura, botaoAltura, formato,
      largura, altura, scaleX, scaleY, anchor,
    });
  }, [nome, andar, x, y, botaoLargura, botaoAltura, formato, largura, altura, scaleX, scaleY, anchor, onDraftChange]);

  useEffect(() => {
    if (!resetSignal) return;
    setNome(initialData?.nome || '');
    setAndar(initialData?.andar || 'terreo');
    setX(String(initialData?.x ?? '50'));
    setY(String(initialData?.y ?? '50'));
    setBotaoLargura(String(initialData?.botaoLargura ?? '8'));
    setBotaoAltura(String(initialData?.botaoAltura ?? '6'));
    setFormato(initialData ? (initialData.formato || 'personalizado') : 'quadrado');
    setLargura(String(initialData?.largura ?? '320'));
    setAltura(String(initialData?.altura ?? '320'));
    setScaleX(String(initialData?.scaleX ?? 1));
    setScaleY(String(initialData?.scaleY ?? 1));
    setAnchor(initialData?.anchor || 'center center');
  }, [resetSignal]);


  const dimensoesPreview = useMemo(() => {
    const w = Math.max(1, Number(largura) || 320);
    const h = Math.max(1, Number(altura) || 320);
    const ampliacaoPrimeiroAndar = andar === 'primeiro' ? 1.1 : 1;
    const escala = Math.min(220 / w, 120 / h) * ampliacaoPrimeiroAndar;

    return {
      width: `${w * escala}px`,
      height: `${h * escala}px`,
    };
  }, [largura, altura, andar]);

  function alterarFormato(novoFormato) {
    setFormato(novoFormato);

    if (PRESETS[novoFormato]) {
      setLargura(String(PRESETS[novoFormato][0]));
      setAltura(String(PRESETS[novoFormato][1]));
    }
  }

  function mostrarMensagem(texto, houveErro = false) {
    setMensagem(texto);
    setErro(houveErro);
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (!['admin', 'editor'].includes(role)) {
      mostrarMensagem('Sua conta não tem permissão para criar pop-ups.', true);
      return;
    }

    if (salvando) return;

    const nomeFinal = nome.trim();
    const w = Number(largura);
    const h = Number(altura);
    const posX = Number(x);
    const posY = Number(y);
    const larguraBotao = Number(botaoLargura);
    const alturaBotao = Number(botaoAltura);

    if (
      !nomeFinal ||
      nomeFinal.length > 70 ||
      !['terreo', 'primeiro'].includes(andar) ||
      !['quadrado', 'horizontal', 'vertical', 'personalizado'].includes(formato) ||
      !numeroValido(w, 160, 1200) ||
      !numeroValido(h, 140, 1200) ||
      !numeroValido(posX, 0, 100) ||
      !numeroValido(posY, 0, 100) ||
      !numeroValido(larguraBotao, 0.1, 100) ||
      !numeroValido(alturaBotao, 0.1, 100)
    ) {
      mostrarMensagem(
        'Confira os campos: nome, formato, janela (160–1200 × 140–1200 px), X/Y (0–100%) e botão (0,1–100%).',
        true,
      );
      return;
    }

    setSalvando(true);
    mostrarMensagem('');

    try {
      const armazenamento = window.localStorage.getItem(STORAGE_KEY);
      let estado = {};

      if (armazenamento !== null) {
        estado = JSON.parse(armazenamento);

        if (
          !estado ||
          typeof estado !== 'object' ||
          Array.isArray(estado)
        ) {
          throw new Error(
            'O conteúdo salvo do mapa possui um formato inválido. Nenhum dado foi alterado.',
          );
        }
      }

      const popups = Array.isArray(estado.popup) ? [...estado.popup] : [];
      const nomeNormalizado = normalizarNome(nomeFinal);

      const duplicado = popups.some(
        (popup) =>
          popup &&
          !popup._deleted &&
          popup.id !== initialData?.id &&
          normalizarNome(popup.nome) === nomeNormalizado,
      );

      if (duplicado) {
        mostrarMensagem('Já existe um pop-up ativo com esse nome.', true);
        setSalvando(false);
        return;
      }

      if (onSave) {
        if (!numeroValido(scaleX, 0.2, 3) || !numeroValido(scaleY, 0.2, 3)) {
          mostrarMensagem('As escalas dos elementos devem ficar entre 20% e 300%.', true);
          setSalvando(false);
          return;
        }
        onSave({
          ...initialData,
          nome: nomeFinal,
          andar,
          formato,
          largura: w,
          altura: h,
          x: posX,
          y: posY,
          botaoLargura: larguraBotao,
          botaoAltura: alturaBotao,
          scaleX: Number(scaleX),
          scaleY: Number(scaleY),
          anchor,
        });
        setSalvando(false);
        return;
      }

      const id =
        'ifm-popup-' +
        Date.now() +
        '-' +
        Math.random().toString(36).slice(2, 9);

      const novoPopup = {
        id,
        nome: nomeFinal,
        andar,
        formato,
        largura: w,
        altura: h,
        x: posX,
        y: posY,
        botaoLargura: larguraBotao,
        botaoAltura: alturaBotao,
      };

      estado.popup = [...popups, novoPopup];

      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(estado),
      );
      await saveCurrentMapState(`Criação do pop-up ${nomeFinal}`);

      let mapaAtualizado = false;

      try {
        const iframe = document.getElementById('legacy-site-frame');

        if (iframe?.contentWindow) {
          const evento = new iframe.contentWindow.Event(
            'ifm:dynamic-popups-updated',
          );

          iframe.contentWindow.dispatchEvent(evento);
          mapaAtualizado = true;
        }
      } catch {
        // O registro já foi salvo; o mapa poderá atualizá-lo ao recarregar.
      }

      mostrarMensagem(
        mapaAtualizado
          ? 'Pop-up criado e salvo no Supabase. Ele já está disponível para todos os visitantes.'
          : 'Pop-up salvo no Supabase. Recarregue o mapa para visualizar o novo botão.',
      );
    } catch (error) {
      mostrarMensagem(
        `Não foi possível salvar o pop-up: ${error.message || String(error)}`,
        true,
      );
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section>
      <p className="ifm-dica">
        {onSave ? 'Edite a área clicável, as dimensões da janela e a escala dos elementos internos. As alterações são compartilhadas com todos os visitantes após o salvamento no Supabase.' : 'Escolha o andar e posicione no mapa a área clicável invisível. Depois, defina o formato e as dimensões da janela que será aberta ao clicar nessa área.'}
      </p>

      <form onSubmit={handleSubmit}>
        <fieldset className="ifm-bloco">
          <legend>Identificação</legend>

          <div className="ifm-popup-identificacao-grade">
          <label className="ifm-campo">
            <span>Nome do pop-up</span>
            <input
              type="text"
              maxLength={70}
              value={nome}
              disabled={Boolean(onSave && initialData?.original)}
              onChange={(event) => setNome(event.target.value)}
              placeholder="Ex.: Laboratório novo"
              required
            />
          </label>

          <label className="ifm-campo">
              <span>Andar</span>
              <select
                value={andar}
                onChange={(event) => {
                  setAndar(event.target.value);
                }}
              >
                <option value="terreo">Térreo</option>
                <option value="primeiro">1º andar</option>
              </select>
            </label>
          </div>
          {onSave && initialData?.original && <p className="ifm-dica">O nome deste pop-up pertence ao mapa original e não pode ser alterado.</p>}
        </fieldset>

        <fieldset className="ifm-bloco">
          <legend>{onSave ? 'Posição e tamanho do botão invisível' : 'Posição e tamanho do botão invisível no mapa'}</legend>

          <div className="ifm-popup-create-map">
            {(() => {
              const source = fonteMapa;
              const alvo = {
                x: Number(x) || 0,
                y: Number(y) || 0,
                w: Number(botaoLargura) || 0.1,
                h: Number(botaoAltura) || 0.1,
              };
              return (
                <MiniMap
                  source={source}
                  categoria={andar === 'primeiro' ? 'popupTriggerPrimeiro' : 'popupTriggerTerreo'}
                  item={alvo}
                  lista={[alvo]}
                  indice={0}
                  nomeSala=""
                  maxLarguraPersonalizada={630}
                  alturaMaximaPersonalizada={738}
                />
              );
            })()}
          </div>

          <div className="ifm-grade largo">
            <label className="ifm-campo">
              <span>X — posição horizontal (%)</span>
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                value={x}
                onChange={(event) => setX(event.target.value)}
                required
              />
            </label>

            <label className="ifm-campo">
              <span>Y — posição vertical (%)</span>
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                value={y}
                onChange={(event) => setY(event.target.value)}
                required
              />
            </label>

            <label className="ifm-campo">
              <span>Largura do botão (%)</span>
              <input
                type="number"
                min="0.1"
                max="100"
                step="any"
                value={botaoLargura}
                onChange={(event) => setBotaoLargura(event.target.value)}
                required
              />
            </label>

            <label className="ifm-campo">
              <span>Altura do botão (%)</span>
              <input
                type="number"
                min="0.1"
                max="100"
                step="any"
                value={botaoAltura}
                onChange={(event) => setBotaoAltura(event.target.value)}
                required
              />
            </label>
          </div>
        </fieldset>

        <fieldset className="ifm-bloco">
          <legend>{onSave ? 'Dimensões da janela' : 'Dimensões e formato da janela'}</legend>

          <p className="ifm-dica">
            Estas medidas definem as medidas da janela aberta após o usuário clicar no botão invisível, não a área clicável no mapa.
          </p>

          {!onSave && <label className="ifm-campo">
            <span>Formato da janela</span>
            <select value={formato} onChange={(event) => alterarFormato(event.target.value)}>
              <option value="quadrado">Quadrado</option>
              <option value="horizontal">Retângulo horizontal</option>
              <option value="vertical">Retângulo vertical</option>
              <option value="personalizado">Dimensões personalizadas</option>
            </select>
          </label>}

          {!onSave && <div
            className="ifm-popup-window-preview-wrap"
            aria-label="Prévia da proporção da janela"
          >
            <div className="ifm-popup-window-preview" style={dimensoesPreview} />
          </div>}

          <div className="ifm-popup-dimensoes">
            <label className="ifm-campo">
              <span>Largura (px)</span>
              <input
                type="number"
                min="160"
                max="1200"
                value={largura}
                onChange={(event) => {
                  setLargura(event.target.value);
                  setFormato('personalizado');
                }}
                required
              />
            </label>

            <label className="ifm-campo">
              <span>Altura (px)</span>
              <input
                type="number"
                min="140"
                max="1200"
                value={altura}
                onChange={(event) => {
                  setAltura(event.target.value);
                  setFormato('personalizado');
                }}
                required
              />
            </label>
          </div>
        </fieldset>

        {onSave && (
          <fieldset className="ifm-bloco">
            <legend>Elementos que estão dentro do pop-up</legend>
            <p className="ifm-dica">Ajuste a escala para reduzir ou ampliar conjuntamente salas, botões, corredores e paredes. A prévia mostra o conteúdo interno. A ancoragem define o ponto que permanece fixo durante a transformação.</p>
            <div className="ifm-popup-content-preview">
              {(() => {
                const popupItem = {
                  popup: initialData?.id || '',
                  x: 0,
                  y: 0,
                  w: 0,
                  h: 0,
                };
                return (
                  <MiniMap
                    source={fonteMapa}
                    categoria={andar === 'primeiro' ? 'popupPrimeiroSq' : 'popupSq'}
                    item={popupItem}
                    lista={[]}
                    indice={-1}
                    nomeSala=""
                    proporcaoPersonalizada={[
                      Math.max(1, (Number(largura) || 320) - 28),
                      Math.max(1, (Number(altura) || 320) - 28),
                    ]}
                    maxLarguraPersonalizada={andar === 'primeiro' ? 475 : 432}
                    alturaMaximaPersonalizada={andar === 'primeiro' ? 396 : 360}
                    escalaConteudoX={Number(scaleX) || 1}
                    escalaConteudoY={Number(scaleY) || 1}
                    origemConteudo={anchor}
                  />
                );
              })()}
            </div>
            <div className="ifm-popup-dimensoes" style={{ marginTop: 14 }}>
              <label className="ifm-campo"><span>Largura dos elementos: <strong>{Math.round(Number(scaleX) * 100)}%</strong></span><input type="range" min="0.2" max="3" step="0.05" value={scaleX} onChange={(event) => setScaleX(event.target.value)} /></label>
              <label className="ifm-campo"><span>Altura dos elementos: <strong>{Math.round(Number(scaleY) * 100)}%</strong></span><input type="range" min="0.2" max="3" step="0.05" value={scaleY} onChange={(event) => setScaleY(event.target.value)} /></label>
            </div>
            <p className="ifm-dica">100% mantém as dimensões atuais. Valores menores liberam espaço para acrescentar novas salas.</p>
            <div className="ifm-campo">
              <span>Ancoragem da escala</span>
              <div className="ifm-popup-anchor-grid" role="group" aria-label="Ancoragem da escala">
                {[
                  ['left top', '↖', 'Superior esquerda'],
                  ['right top', '↗', 'Superior direita'],
                  ['center center', '•', 'Centro'],
                  ['left bottom', '↙', 'Inferior esquerda'],
                  ['right bottom', '↘', 'Inferior direita'],
                ].map(([value, symbol, label]) => <button key={value} type="button" aria-label={label} title={label} aria-pressed={anchor === value} onClick={() => setAnchor(value)}>{symbol}</button>)}
              </div>
            </div>
          </fieldset>
        )}

        {mensagem && (
          <div
            className={`ifm-tela-aviso ${erro ? 'erro' : ''}`}
            role={erro ? 'alert' : 'status'}
          >
            {mensagem}
          </div>
        )}

        <div className="ifm-popup-acoes">
          <button
            type="submit"
            className="ifm-btn ifm-verde"
            disabled={salvando}
          >
            {salvando ? 'Salvando…' : onSave ? 'Salvar alterações' : 'Criar pop-up'}
          </button>

          {onReset && (
            <button
              type="button"
              className="ifm-btn ifm-neutro"
              onClick={onReset}
            >
              Redefinir
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              className="ifm-btn ifm-perigo"
              onClick={onDelete}
            >
              Deletar pop-up
            </button>
          )}

          {onCancel && (
            <button
              type="button"
              className="ifm-btn ifm-neutro"
              onClick={onCancel}
            >
              Cancelar
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

export default PopupCreator;
