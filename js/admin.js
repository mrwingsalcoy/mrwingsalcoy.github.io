// =====================================
// CONFIGURACIÓN
// =====================================

const API_URL = "https://misty-tooth-6094.oquijandriagarcia.workers.dev/";
// PEDIDOS Y VISTA ACTUAL
let pedidosCargados = [];
let idsPedidosConocidos = null;
let ignorarPedidosAlRegresar = false;
let temporizadorPedidos = null;
let vistaActual = "activos";
let filtroBusqueda = "";
let graficoVentas = null;

const loginSection = document.getElementById("login-section");
const dashboardSection = document.getElementById("dashboard-section");

const loginForm = document.getElementById("login-form");
const loginError = document.getElementById("login-error");

const ordersContainer = document.getElementById("orders-container");

// SONIDO DE NUEVOS PEDIDOS
const botonSonido = document.getElementById("activar-sonido");
const estadoSonido = document.getElementById("estado-sonido");

let contextoAudio = null;
let sonidoActivado = false;

let token = sessionStorage.getItem("mrwings_admin_token");
// DETECTAR CUANDO EL PANEL PASA A SEGUNDO PLANO O REGRESA
document.addEventListener("visibilitychange", function() {

    if (document.hidden) {

        ignorarPedidosAlRegresar = true;

    } else if (token && !dashboardSection.hidden) {

        cargarPedidos(true);

    }

});
// =====================================
// REGISTRO DEL SERVICE WORKER
// =====================================

if ("serviceWorker" in navigator) {

    window.addEventListener("load", async function () {

        try {

            const registro = await navigator.serviceWorker.register(
                "/firebase-messaging-sw.js"
            );

            console.log("Service Worker registrado:", registro);

        } catch (error) {

            console.error("Error al registrar Service Worker:", error);

        }

    });

}

// =====================================
// CONEXIÓN CON CLOUDFLARE
// =====================================

async function llamarAPI(datos) {

    const datosEnviar = { ...datos };

    // ENVIAR TOKEN DE ADMINISTRADOR
    if (token) {
        datosEnviar.token = token;
    }

    const respuesta = await fetch(API_URL, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(datosEnviar)
    });

    const resultado = await respuesta.json();

    if (!respuesta.ok) {
        throw new Error(resultado.error || "Error de conexión");
    }

    return resultado;
}

// =====================================
// CAMPANILLA DE NUEVO PEDIDO
// =====================================

function reproducirCampanilla() {

   if (!sonidoActivado || !contextoAudio) {
    console.log("Sonido desactivado o audio no inicializado");
    return;
}
console.log("Estado del audio:", contextoAudio.state);
console.log("Sonido activado:", sonidoActivado);
    
if (contextoAudio.state !== "running") {
    console.log("Audio suspendido:", contextoAudio.state);
    return;
}

    const ahora = contextoAudio.currentTime;

    function tono(frecuencia, inicio, duracion) {

        const oscilador = contextoAudio.createOscillator();
        const volumen = contextoAudio.createGain();

        oscilador.type = "sine";
        oscilador.frequency.value = frecuencia;

        volumen.gain.setValueAtTime(0.0001, ahora + inicio);

        volumen.gain.exponentialRampToValueAtTime(
            0.25,
            ahora + inicio + 0.03
        );

        volumen.gain.exponentialRampToValueAtTime(
            0.0001,
            ahora + inicio + duracion
        );

        oscilador.connect(volumen);
        volumen.connect(contextoAudio.destination);

        oscilador.start(ahora + inicio);
        oscilador.stop(ahora + inicio + duracion);
    }

    tono(1046, 0, 0.7);
    tono(1318, 0.35, 0.9);
}

// ACTIVAR SONIDO DESDE EL BOTÓN

botonSonido.addEventListener("click", async function () {

    try {

        const AudioContextClass =
            window.AudioContext || window.webkitAudioContext;

        if (!AudioContextClass) {
            throw new Error("El navegador no admite sonido.");
        }

        if (!contextoAudio) {
            contextoAudio = new AudioContextClass();
        }

        await contextoAudio.resume();

        sonidoActivado = true;

        estadoSonido.textContent =
            "✅ Campanilla activada. Esperando nuevos pedidos.";

        reproducirCampanilla();

    } catch (error) {

        estadoSonido.textContent =
            "No se pudo activar el sonido. Inténtalo nuevamente.";

        console.error(error);

    }

});

// =====================================
// CARGAR PEDIDOS
// =====================================

async function cargarPedidos(silencioso = false) {

    if (!silencioso) {
        ordersContainer.innerHTML = "<p>Cargando pedidos...</p>";
    }

    try {

        const resultado = await llamarAPI({
            action: "admin_list",
            token: token
        });

        if (!resultado.success) {
            throw new Error("No se pudieron cargar los pedidos");
        }

// DETECTAR PEDIDOS NUEVOS
const idsActuales = resultado.pedidos.map(pedido => Number(pedido.id));

if (idsPedidosConocidos !== null && !ignorarPedidosAlRegresar) {

    const hayPedidosNuevos = idsActuales.some(
        id => !idsPedidosConocidos.includes(id)
    );

if (hayPedidosNuevos) {

    console.log("¡Ha llegado un pedido nuevo!");

    estadoSonido.textContent =
        "🔔 ¡Pedido nuevo detectado! Intentando reproducir la campanilla.";

    reproducirCampanilla();
}

}
// REINICIAR CONTROL AL REGRESAR AL PANEL
if (!document.hidden) {
    ignorarPedidosAlRegresar = false;
}
        
// GUARDAR LOS IDS CONOCIDOS
idsPedidosConocidos = idsActuales;

pedidosCargados = resultado.pedidos;

mostrarPedidos(pedidosCargados);

    } catch(error) {

        ordersContainer.innerHTML = "";

        if (error.message.includes("Sesión")) {

            if (temporizadorPedidos !== null) {
                 clearInterval(temporizadorPedidos);
                    temporizadorPedidos = null;
                }

            idsPedidosConocidos = null;

            sessionStorage.removeItem("mrwings_admin_token");

            token = null;

            dashboardSection.hidden = true;
            loginSection.hidden = false;

            loginError.textContent =
                "Tu sesión ha caducado. Inicia sesión nuevamente.";

        } else {

            ordersContainer.textContent = error.message;

        }

    }

}
// =====================================
// INICIAR SESIÓN
// =====================================

loginForm.addEventListener("submit", async function(event) {

    event.preventDefault();

    loginError.textContent = "Comprobando acceso...";

    const password = document.getElementById("admin-password").value;

    try {

        const resultado = await llamarAPI({
            action: "admin_login",
            password: password
        });

        if (!resultado.success || !resultado.token) {
            throw new Error("No se pudo iniciar sesión");
        }

        token = resultado.token;

        sessionStorage.setItem("mrwings_admin_token", token);

        document.getElementById("admin-password").value = "";

        loginError.textContent = "";

mostrarPanel();
await cargarModoPruebas();
await cargarSolicitudesCanje();
await cargarPedidos();
iniciarComprobacionPedidos();

    } catch(error) {

        loginError.textContent = error.message;

    }

});

// =====================================
// MOSTRAR PANEL
// =====================================

function mostrarPanel() {

    loginSection.hidden = true;
    dashboardSection.hidden = false;

}
// =====================================
// COMPROBAR PEDIDOS AUTOMÁTICAMENTE
// =====================================

function iniciarComprobacionPedidos() {

    if (temporizadorPedidos !== null) {
        clearInterval(temporizadorPedidos);
    }

    temporizadorPedidos = setInterval(() => {

        if (token && !dashboardSection.hidden && !document.hidden) {
    cargarPedidos(true);
}

    }, 15000);

}
// =====================================
// CERRAR SESIÓN
// =====================================

document.getElementById("logout-button").addEventListener("click", function() {

    // DETENER COMPROBACIÓN AUTOMÁTICA
    if (temporizadorPedidos !== null) {
        clearInterval(temporizadorPedidos);
        temporizadorPedidos = null;
    }

    // REINICIAR DETECCIÓN DE PEDIDOS
    idsPedidosConocidos = null;

    sessionStorage.removeItem("mrwings_admin_token");

    token = null;

    dashboardSection.hidden = true;
    loginSection.hidden = false;

    loginError.textContent = "";

});
// =====================================
// CAMBIAR ENTRE PEDIDOS Y OPINIONES
// =====================================

const tabActivos = document.getElementById("tab-activos");
const tabHistorial = document.getElementById("tab-historial");
const tabOpiniones = document.getElementById("tab-opiniones");

const historyContainer = document.getElementById("history-container");
const opinionesContainer = document.getElementById("opiniones-container");

function activarPestana(pestana) {

    [tabActivos, tabHistorial, tabOpiniones].forEach(tab => {
        tab.classList.remove("active");
    });

    pestana.classList.add("active");
}

tabActivos.addEventListener("click", function() {

    vistaActual = "activos";
    filtroBusqueda = "";
    document.getElementById("buscar-pedido").value = "";

    activarPestana(this);

    ordersContainer.hidden = false;
    historyContainer.hidden = true;
    opinionesContainer.hidden = true;

    mostrarPedidos(pedidosCargados);

});

tabHistorial.addEventListener("click", function() {

    vistaActual = "historial";
    filtroBusqueda = "";
    document.getElementById("buscar-pedido").value = "";

    activarPestana(this);

    ordersContainer.hidden = true;
    historyContainer.hidden = false;
    opinionesContainer.hidden = true;

    mostrarPedidos(pedidosCargados);

});

tabOpiniones.addEventListener("click", function() {

    activarPestana(this);

    ordersContainer.hidden = true;
    historyContainer.hidden = true;
    opinionesContainer.hidden = false;

    cargarOpinionesAdmin();

});

// =====================================
// CARGAR OPINIONES EN ADMINISTRACIÓN
// =====================================

async function cargarOpinionesAdmin() {

    opinionesContainer.innerHTML = "<p>Cargando opiniones...</p>";

    try {

        const resultado = await llamarAPI({
            action: "opiniones_admin_list",
            token: token
        });

        if (!resultado.success) {
            throw new Error("No se pudieron cargar las opiniones.");
        }

        opinionesContainer.replaceChildren();

        if (!resultado.opiniones.length) {
            opinionesContainer.textContent = "Todavía no hay opiniones recibidas.";
            return;
        }

        resultado.opiniones.forEach(opinion => {

            const tarjeta = document.createElement("div");
            tarjeta.className = "opinion-admin-card";

            const nombre = document.createElement("h3");
            nombre.textContent = opinion.nombre;

            const estrellas = document.createElement("p");
            estrellas.className = "opinion-estrellas";
            estrellas.textContent = "★".repeat(Number(opinion.valoracion));

            const comentario = document.createElement("p");
            comentario.textContent = opinion.comentario;

            const estado = document.createElement("p");
            estado.textContent = "Estado: " + opinion.estado;

            const botones = document.createElement("div");
            botones.className = "opinion-admin-botones";

            const aprobar = document.createElement("button");
            aprobar.textContent = "✅ Aprobar";

            aprobar.addEventListener("click", () => {
                actualizarEstadoOpinion(opinion.id, "Aprobada");
            });

            const rechazar = document.createElement("button");
            rechazar.textContent = "❌ Rechazar";

            rechazar.addEventListener("click", () => {
                actualizarEstadoOpinion(opinion.id, "Rechazada");
            });

            botones.append(aprobar, rechazar);

            tarjeta.append(nombre, estrellas, comentario, estado, botones);

            opinionesContainer.appendChild(tarjeta);

        });

    } catch(error) {

        opinionesContainer.textContent = error.message;

    }

}

// =====================================
// ACTUALIZAR ESTADO DE UNA OPINIÓN
// =====================================

async function actualizarEstadoOpinion(id, estado) {

    try {

        const resultado = await llamarAPI({
            action: "opiniones_admin_update",
            token: token,
            id: id,
            estado: estado
        });

        if (!resultado.success) {
            throw new Error("No se pudo actualizar la opinión.");
        }

        await cargarOpinionesAdmin();

    } catch(error) {

        alert(error.message);

    }

}

// =====================================
// GRÁFICO DE VENTAS DE LOS ÚLTIMOS 7 DÍAS
// =====================================

function actualizarGraficoVentas(pedidos) {

    const ahora = new Date();

    const partes = new Intl.DateTimeFormat("es-ES", {
        timeZone: "Europe/Madrid",
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
    }).formatToParts(ahora);

    const dia = Number(partes.find(p => p.type === "day").value);
    const mes = Number(partes.find(p => p.type === "month").value);
    const anio = Number(partes.find(p => p.type === "year").value);

    const etiquetas = [];
    const ventas = [];

    for (let i = 6; i >= 0; i--) {

        const fecha = new Date(Date.UTC(anio, mes - 1, dia - i));

        const diaFecha = String(fecha.getUTCDate()).padStart(2, "0");
        const mesFecha = String(fecha.getUTCMonth() + 1).padStart(2, "0");
        const anioFecha = fecha.getUTCFullYear();

        const fechaTexto = `${diaFecha}/${mesFecha}/${String(anioFecha).slice(-2)}`;

        etiquetas.push(`${diaFecha}/${mesFecha}`);

        const totalDia = pedidos
            .filter(pedido => {
                const coincidencia = String(pedido.fecha || "").match(
                    /^(\d{2})\/(\d{2})\/(\d{2,4})/
                );

                if (!coincidencia) return false;

                const anioPedido = coincidencia[3].length === 2
                    ? "20" + coincidencia[3]
                    : coincidencia[3];

                return `${coincidencia[1]}/${coincidencia[2]}/${anioPedido}` ===
                    `${diaFecha}/${mesFecha}/${anioFecha}`;
            })
            .reduce((total, pedido) => total + Number(pedido.total || 0), 0);

        ventas.push(totalDia);
    }

    const contexto = document.getElementById("grafico-ventas");

    if (!contexto) return;

    if (graficoVentas) {
        graficoVentas.destroy();
    }

    graficoVentas = new Chart(contexto, {
        type: "bar",
        data: {
            labels: etiquetas,
            datasets: [{
                label: "Ventas (€)",
                data: ventas,
                backgroundColor: "#ff6b00",
                borderRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    labels: {
                        color: "#ffffff"
                    }
                }
            },
            scales: {
                x: {
                    ticks: { color: "#ffffff" },
                    grid: { color: "#333333" }
                },
                y: {
                    beginAtZero: true,
                    ticks: { color: "#ffffff" },
                    grid: { color: "#333333" }
                }
            }
        }
    });
}
    // =====================================
    // MOSTRAR PEDIDOS Y ESTADÍSTICAS
    // =====================================

    function mostrarPedidos(pedidos) {

        // SELECCIONAR CONTENEDOR SEGÚN LA PESTAÑA
        const contenedor = vistaActual === "activos"
            ? ordersContainer
            : document.getElementById("history-container");

        contenedor.innerHTML = "";

    const ahora = new Date();
    // FECHA DE INICIO DE LA NUEVA GESTIÓN
const fechaInicioGestion = "2026-11-25";

    const partesHoy = new Intl.DateTimeFormat("es-ES", {
        timeZone: "Europe/Madrid",
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
    }).formatToParts(ahora);

    const diaHoy = Number(partesHoy.find(p => p.type === "day").value);
    const mesHoy = Number(partesHoy.find(p => p.type === "month").value);
    const anioHoy = Number(partesHoy.find(p => p.type === "year").value);

// FECHA DE HOY EN FORMATO YYYY-MM-DD
const fechaHoy = `${anioHoy}-${String(mesHoy).padStart(2, "0")}-${String(diaHoy).padStart(2, "0")}`;

// CALCULAR AYER
const fechaAyerDate = new Date(Date.UTC(anioHoy, mesHoy - 1, diaHoy - 1));
const fechaAyer = fechaAyerDate.toISOString().slice(0, 10);

// CALCULAR LOS ÚLTIMOS 7 DÍAS, INCLUYENDO HOY
const fechasSemana = [];

for (let i = 0; i < 7; i++) {
    const fecha = new Date(Date.UTC(anioHoy, mesHoy - 1, diaHoy - i));
    fechasSemana.push(fecha.toISOString().slice(0, 10));
}

// CONVERTIR FECHA DEL PEDIDO A YYYY-MM-DD
function obtenerFechaPedido(fechaTexto) {

    const texto = String(fechaTexto || "");

    // FORMATO ISO: 2026-11-30T21:22:00.000Z
    const fechaISO = texto.match(
        /^(\d{4})-(\d{2})-(\d{2})/
    );

    if (fechaISO) {
        return `${fechaISO[1]}-${fechaISO[2]}-${fechaISO[3]}`;
    }

    // FORMATO ANTIGUO: 30/11/26
    const coincidencia = texto.match(
        /^(\d{2})\/(\d{2})\/(\d{2,4})/
    );

    if (!coincidencia) return null;

    const dia = coincidencia[1];
    const mes = coincidencia[2];
    let anio = coincidencia[3];

    if (anio.length === 2) {
        anio = "20" + anio;
    }

    return `${anio}-${mes}-${dia}`;
}

// PEDIDOS DE LA NUEVA GESTIÓN
const pedidosGestion = pedidos.filter(pedido => {
    const fecha = obtenerFechaPedido(pedido.fecha);
    return fecha && fecha >= fechaInicioGestion;
});

// =====================================
// EXCLUIR PEDIDOS CANCELADOS
// =====================================

const pedidosGestionValidos = pedidosGestion.filter(pedido => {

    let productos = pedido.productos;

    if (typeof productos === "string") {
        try {
            productos = JSON.parse(productos);
        } catch (error) {
            console.error(
                "Error al leer los productos del pedido:",
                pedido.numero_pedido
            );
            return false;
        }
    }

    return (
        pedido.estado !== "Cancelado" &&
        productos?.esPrueba !== true
    );

});

// PEDIDOS DE HOY
const pedidosHoy = pedidosGestionValidos.filter(pedido =>
    obtenerFechaPedido(pedido.fecha) === fechaHoy
);

// VENTAS DE HOY
const ventasHoy = pedidosHoy.reduce(
    (total, pedido) => total + Number(pedido.total || 0),
    0
);

// VENTAS DE AYER
const ventasAyer = pedidosGestionValidos
    .filter(pedido => obtenerFechaPedido(pedido.fecha) === fechaAyer)
    .reduce((total, pedido) => total + Number(pedido.total || 0), 0);

// VENTAS DE LOS ÚLTIMOS 7 DÍAS
const ventasSemana = pedidosGestionValidos
    .filter(pedido => fechasSemana.includes(obtenerFechaPedido(pedido.fecha)))
    .reduce((total, pedido) => total + Number(pedido.total || 0), 0);

// PEDIDOS ENTREGADOS
const pedidosEntregados = pedidosGestionValidos.filter(
    pedido => pedido.estado === "Entregado"
);

// TICKET MEDIO
const ventasEntregadas = pedidosEntregados.reduce(
    (total, pedido) => total + Number(pedido.total || 0),
    0
);

const ticketMedio = pedidosEntregados.length > 0
    ? ventasEntregadas / pedidosEntregados.length
    : 0;

// ACTUALIZAR ESTADÍSTICAS
document.getElementById("total-pedidos").textContent = pedidosHoy.length;

document.getElementById("ventas-hoy").textContent = euros(ventasHoy);

document.getElementById("ventas-ayer").textContent = euros(ventasAyer);

document.getElementById("ventas-semana").textContent = euros(ventasSemana);

document.getElementById("pedidos-entregados").textContent =
    pedidosEntregados.length;

document.getElementById("ticket-medio").textContent = euros(ticketMedio);

// ACTUALIZAR GRÁFICO SIN CANCELADOS
actualizarGraficoVentas(pedidosGestionValidos);          
// FILTRAR PEDIDOS SEGÚN LA PESTAÑA
let pedidosVista = vistaActual === "activos"
    ? pedidosGestion.filter(pedido =>
        !["Entregado", "Cancelado"].includes(pedido.estado)
    )
    : pedidos.filter(pedido =>
        obtenerFechaPedido(pedido.fecha) < fechaInicioGestion ||
        ["Entregado", "Cancelado"].includes(pedido.estado)
    );

// APLICAR BUSCADOR
if (filtroBusqueda.trim() !== "") {

    const busqueda = filtroBusqueda.toLowerCase().trim();

    pedidosVista = pedidosVista.filter(pedido => {

        return (
            String(pedido.numero_pedido || "").toLowerCase().includes(busqueda) ||
            String(pedido.cliente || "").toLowerCase().includes(busqueda) ||
            String(pedido.telefono || "").toLowerCase().includes(busqueda) ||
            String(pedido.estado || "").toLowerCase().includes(busqueda)
        );

    });

}

// MENSAJE SI NO HAY PEDIDOS
if (pedidosVista.length === 0) {

    contenedor.innerHTML = filtroBusqueda.trim() !== ""
        ? "<p>No se encontraron pedidos con esa búsqueda.</p>"
        : vistaActual === "activos"
            ? "<p>No hay pedidos activos.</p>"
            : "<p>Todavía no hay pedidos entregados.</p>";

    return;

}    
// MOSTRAR PEDIDOS
pedidosVista.forEach(pedido => {

    const tarjeta = document.createElement("div");

tarjeta.className = "admin-card tarjeta-pedido";

    let productos = {};

    try {

        productos = typeof pedido.productos === "string"
            ? JSON.parse(pedido.productos)
            : pedido.productos;

    } catch(error) {

        productos = {};

    }

    const esPedidoPrueba = productos.esPrueba === true;
    const items = productos.items || [];

    // =====================================
// INFORMACIÓN ECONÓMICA Y DELIVERY
// =====================================

const resumenEconomico = `

    <div class="resumen-economico">

        <h4 style="color:#ff6b00;">🧾 DESGLOSE DEL PEDIDO</h4>

        <p>Subtotal:
            <strong>${productos.subtotal !== undefined
                ? euros(Number(productos.subtotal))
                : "No disponible"}</strong>
        </p>

        ${Number(productos.descuento || 0) > 0 ? `
            <p>🔥 Descuento:
                <strong>-${euros(Number(productos.descuento))}</strong>
            </p>
        ` : ""}

        <p>📍 Distancia:
            <strong>${productos.distancia !== undefined
                ? Number(productos.distancia).toFixed(2) + " km"
                : "No disponible"}</strong>
        </p>

        <p>🛵 Delivery:
            <strong>${productos.delivery !== undefined
                ? euros(Number(productos.delivery))
                : "No disponible"}</strong>
        </p>

        <p>💳 Método de pago:
            <strong>${escapar(productos.metodoPago || "No indicado")}</strong>
        </p>

        <hr>

        <h3 style="color:#ff6b00;">
            💰 TOTAL: ${euros(Number(pedido.total))}
        </h3>

    </div>

`;

const detalle = items.map(item => {

    const sabor = escapar(item.sabor);
    const unidades = Number(item.unidades || 1);

    // COMBOS
    if (item.tipo === "combo") {
        return `
            <p>
                🎁 <strong>${sabor}</strong>
                — ${escapar(item.descripcion || "")}
                <br>
                Sabores: ${escapar((item.sabores || []).join(", "))}
                <br>
                Cantidad: ${unidades}
            </p>
        `;
    }

// BEBIDAS
if (item.tipo === "bebida") {
    return `
        <p>
            🥤 <strong>${sabor}</strong>
            <br>
            Cantidad: ${Number(item.cantidad || 1) * unidades}
        </p>
    `;
}

    // SALSAS
    if (item.sabor.startsWith("SALSA ")) {
        return `
            <p>
                🌶️ <strong>${sabor}</strong>
                <br>
                Cantidad: ${unidades}
            </p>
        `;
    }

    // POSTRES
    if (
        item.sabor.includes("PASIÓN") ||
        item.sabor.includes("OVERNIGHT")
    ) {
        return `
            <p>
                🍰 <strong>${sabor}</strong>
                <br>
                Cantidad: ${unidades}
            </p>
        `;
    }

    // ALITAS
    return `
        <p>
            🍗 <strong>${sabor}</strong>
            — ${Number(item.cantidad || 0)} alitas
            <br>
            Cantidad: ${unidades}
        </p>
    `;

}).join("");

        // =====================================
        // HISTORIAL: PEDIDOS DESPLEGABLES
        // =====================================

        if (vistaActual === "historial") {

            tarjeta.style.padding = "0";
            tarjeta.style.overflow = "hidden";

            tarjeta.innerHTML = `
                <button class="historial-toggle"
                        type="button"
                        style="width:100%; padding:18px; background:#202020;
                        color:#ff6b00; border:none; text-align:left;
                        font-size:19px; font-weight:bold; cursor:pointer;">

                    📋 ${escapar(pedido.numero_pedido)}

${esPedidoPrueba ? `
    <span style="
        background:#ff6b00;
        color:#fff;
        font-size:11px;
        padding:4px 8px;
        border-radius:5px;
        margin-left:8px;
        vertical-align:middle;">
        🧪 PRUEBA
    </span>
` : ""}
                    <span style="float:right;">▼</span>

                </button>

                <div class="historial-detalle" hidden
                    style="padding:20px;">

                    <p>📅 ${escapar(pedido.fecha)}</p>
                    <p>👤 ${escapar(pedido.cliente)}</p>
                    <p>📞 ${escapar(pedido.telefono)}</p>
                    <p>📍 ${escapar(pedido.direccion)}</p>

                    <hr>

                    <strong>🍗 PRODUCTOS</strong>

                    ${detalle}

                    ${productos.observaciones
                        ? `<p>📝 ${escapar(productos.observaciones)}</p>`
                        : ""}

                    <hr>

                    ${resumenEconomico}

<p>Estado: <strong>${escapar(pedido.estado || "Sin estado")}</strong></p>

${pedido.estado === "Cancelado" ? `
    <p style="color:#ff6b00;">
        ❌ Motivo de cancelación:
        <strong>${escapar(productos.motivoCancelacion || "No indicado")}</strong>
    </p>
` : ""}

                </div>
            `;

        } else {

        // =====================================
        // PEDIDOS ACTIVOS: INFORMACIÓN COMPLETA
        // =====================================

        tarjeta.innerHTML = `
           <div class="pedido-cabecera">

    <h3>
    ${escapar(pedido.numero_pedido)}

    ${esPedidoPrueba ? `
        <span style="
            background:#ff6b00;
            color:#fff;
            font-size:11px;
            padding:4px 8px;
            border-radius:5px;
            margin-left:8px;
            vertical-align:middle;">
            🧪 PRUEBA
        </span>
    ` : ""}
</h3>

    <span class="estado-etiqueta"
          data-estado="${escapar(pedido.estado || "Pendiente")}">
        ${escapar(pedido.estado || "Pendiente")}
    </span>

</div>

            <p>📅 ${escapar(pedido.fecha)}</p>
            <p>👤 ${escapar(pedido.cliente)}</p>
            <p>📞 ${escapar(pedido.telefono)}</p>
            <p>📍 ${escapar(pedido.direccion)}</p>

            <hr>

            <strong>🍗 PRODUCTOS</strong>

            ${detalle}

            ${productos.observaciones
                ? `<p>📝 ${escapar(productos.observaciones)}</p>`
                : ""}

            <hr>

            ${resumenEconomico}

            <label>Estado del pedido:</label>

            <select class="form-select mt-2 estado-pedido"
                    data-id="${Number(pedido.id)}">

                ${["Pendiente", "Preparando", "En reparto", "Entregado", "Cancelado"].map(estado => `
                    <option value="${estado}"
                        ${pedido.estado === estado ? "selected" : ""}>
                        ${estado}
                    </option>
                `).join("")}

            </select>

            <button class="btn-admin mt-3 guardar-estado"
                    data-id="${Number(pedido.id)}">
                Guardar estado
            </button>
        `;

    }

    contenedor.appendChild(tarjeta);

    // =====================================
// COLORES SEGÚN ESTADO DEL PEDIDO
// =====================================

const selectorEstado = tarjeta.querySelector(".estado-pedido");

if (selectorEstado) {

    function colorearEstado() {

        const colores = {
            "Pendiente": "#ff9800",
            "Preparando": "#2196f3",
            "En reparto": "#9c27b0",
            "Entregado": "#4caf50",
            "Cancelado": "#f44336"
        };

        const color = colores[selectorEstado.value] || "#444";

        selectorEstado.style.borderColor = color;
        selectorEstado.style.color = color;
        selectorEstado.style.fontWeight = "bold";
    }

    colorearEstado();

    selectorEstado.addEventListener("change", colorearEstado);
}

});

// =====================================
// ACTIVAR DESPLEGABLES DEL HISTORIAL
// =====================================

if (vistaActual === "historial") {

    document.querySelectorAll(".historial-toggle").forEach(boton => {

        boton.addEventListener("click", function() {

            const detalle = this.nextElementSibling;

            detalle.hidden = !detalle.hidden;

            this.querySelector("span").textContent =
                detalle.hidden ? "▼" : "▲";

        });

    });

}

activarBotonesEstado();

}
// =====================================
// BUSCADOR DE PEDIDOS
// =====================================

document.getElementById("buscar-pedido").addEventListener("input", function() {

    filtroBusqueda = this.value;

    mostrarPedidos(pedidosCargados);

});     

// =====================================
// ACTUALIZAR ESTADO
// =====================================

function activarBotonesEstado() {

    document.querySelectorAll(".guardar-estado").forEach(boton => {

        boton.addEventListener("click", async function() {

            const id = Number(this.dataset.id);

            const selector = document.querySelector(
                `.estado-pedido[data-id="${id}"]`
            );

            const estado = selector.value;

            let motivoCancelacion = "";

            // SOLICITAR MOTIVO SI SE CANCELA
            if (estado === "Cancelado") {

                motivoCancelacion = prompt(
                    "¿Cuál es el motivo de la cancelación?"
                );

                if (!motivoCancelacion || !motivoCancelacion.trim()) {
                    alert("Debes indicar el motivo de la cancelación.");
                    return;
                }

                motivoCancelacion = motivoCancelacion.trim();
            }

            this.disabled = true;
            this.textContent = "Guardando...";

            try {

                await llamarAPI({
                    action: "admin_update",
                    token: token,
                    id: id,
                    estado: estado,
                    motivoCancelacion: motivoCancelacion
                });

alert("Estado actualizado correctamente.");

await cargarPedidos();

// BUSCAR EL PEDIDO ACTUALIZADO
if (["Preparando", "En reparto", "Entregado"].includes(estado)) {

    const pedidoActualizado = pedidosCargados.find(
        pedido => Number(pedido.id) === id
    );

    if (pedidoActualizado) {
        mostrarBotonWhatsApp(pedidoActualizado, estado);
    }

}

            } catch(error) {

                alert("No se pudo actualizar: " + error.message);

                this.disabled = false;
                this.textContent = "Guardar estado";

            }

        });

    });

}

// =====================================
// ACTUALIZAR LISTA
// =====================================

document.getElementById("refresh-button").addEventListener("click", cargarPedidos);

// =====================================
// FUNCIONES AUXILIARES
// =====================================

function euros(valor) {

    return new Intl.NumberFormat("es-ES", {
        style: "currency",
        currency: "EUR"
    }).format(valor);

}

function escapar(valor) {

    return String(valor ?? "").replace(/[&<>"']/g, caracter => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[caracter]);

}
// =====================================
// FILTRAR VENTAS POR FECHAS
// =====================================

document.getElementById("filtrar-fechas").addEventListener("click", function() {

    const desde = document.getElementById("fecha-desde").value;
    const hasta = document.getElementById("fecha-hasta").value;
    const resultado = document.getElementById("resultado-fechas");

    if (!desde || !hasta) {
        resultado.textContent = "Selecciona las dos fechas.";
        return;
    }

    if (desde > hasta) {
        resultado.textContent = "La fecha inicial no puede ser posterior a la final.";
        return;
    }

const pedidosFiltrados = pedidosCargados.filter(pedido => {

    const fechaPedido = obtenerFechaPedido(pedido.fecha);

    if (!fechaPedido || fechaPedido < desde || fechaPedido > hasta) {
        return false;
    }

    let productos = pedido.productos;

    if (typeof productos === "string") {
        try {
            productos = JSON.parse(productos);
        } catch (error) {
            return false;
        }
    }

    // EXCLUIR CANCELADOS Y PEDIDOS DE PRUEBA
    return (
        pedido.estado !== "Cancelado" &&
        productos?.esPrueba !== true
    );

});

    const totalVentas = pedidosFiltrados.reduce(
        (total, pedido) => total + Number(pedido.total || 0),
        0
    );

    const totalEntregados = pedidosFiltrados.filter(
        pedido => pedido.estado === "Entregado"
    ).length;

    resultado.innerHTML = `
        <p>📦 Pedidos encontrados: <strong>${pedidosFiltrados.length}</strong></p>
        <p>💰 Ventas totales: <strong>${euros(totalVentas)}</strong></p>
        <p>✅ Pedidos entregados: <strong>${totalEntregados}</strong></p>
    `;

});

// LIMPIAR FILTRO

document.getElementById("limpiar-fechas").addEventListener("click", function() {

    document.getElementById("fecha-desde").value = "";
    document.getElementById("fecha-hasta").value = "";
    document.getElementById("resultado-fechas").innerHTML = "";

});
// =====================================
// EXPORTAR PEDIDOS A EXCEL
// =====================================

document.getElementById("exportar-excel").addEventListener("click", function() {

    if (typeof XLSX === "undefined") {
        alert("No se ha podido cargar la biblioteca de Excel.");
        return;
    }

    const desde = document.getElementById("fecha-desde").value;
    const hasta = document.getElementById("fecha-hasta").value;

    if ((desde && !hasta) || (!desde && hasta)) {
        alert("Selecciona las dos fechas para exportar un periodo.");
        return;
    }

    if (desde && hasta && desde > hasta) {
        alert("La fecha inicial no puede ser posterior a la final.");
        return;
    }

// EXPORTAR SOLO PEDIDOS REALES Y NO CANCELADOS
let pedidosExportar = pedidosCargados.filter(pedido => {

    const fechaPedido = obtenerFechaPedido(pedido.fecha);

    if (desde && (!fechaPedido || fechaPedido < desde || fechaPedido > hasta)) {
        return false;
    }

    let productos = pedido.productos;

    if (typeof productos === "string") {
        try {
            productos = JSON.parse(productos);
        } catch (error) {
            return false;
        }
    }

    return (
        pedido.estado !== "Cancelado" &&
        productos?.esPrueba !== true
    );

});

    if (pedidosExportar.length === 0) {
        alert("No hay pedidos para exportar.");
        return;
    }

    const filas = pedidosExportar.map(pedido => {

        let productos = {};

        try {
            productos = typeof pedido.productos === "string"
                ? JSON.parse(pedido.productos)
                : pedido.productos;
        } catch(error) {
            productos = {};
        }

        const items = productos.items || [];

        const detalle = items.map(item => {

            if (item.tipo === "combo") {
                return `${item.sabor} - ${item.descripcion || ""} - Sabores: ${(item.sabores || []).join(", ")} - Cantidad: ${Number(item.unidades || 1)}`;
            }

if (item.sabor === "WINGSCHAUFA DE POLLO") {
    return `${item.sabor} - 1 plato - Cantidad: ${Number(item.unidades || 1)}`;
}

return `${item.sabor} - ${Number(item.cantidad || 0)} alitas - Cantidad: ${Number(item.unidades || 1)}`;

        }).join(" | ");

    return {
    "Número de pedido": pedido.numero_pedido,
    "Fecha": pedido.fecha,
    "Cliente": pedido.cliente,
    "Teléfono": pedido.telefono,
    "Dirección": pedido.direccion,
    "Productos": detalle,
    "Observaciones del cliente": productos.observaciones || "Sin observaciones",

    // DESGLOSE ECONÓMICO Y DELIVERY
    "Subtotal (€)": Number(productos.subtotal ?? 0),
    "Descuento (€)": Number(productos.descuento ?? 0),
    "Distancia (km)": Number(productos.distancia ?? 0),
    "Delivery (€)": Number(productos.delivery ?? 0),
    "Método de pago": productos.metodoPago || "No indicado",

"Total (€)": Number(pedido.total || 0),
"Estado": pedido.estado,
"Tipo de pedido": productos.esPrueba === true ? "PRUEBA" : "REAL",
"Motivo de cancelación": productos.motivoCancelacion || ""
};
    });

    const hoja = XLSX.utils.json_to_sheet(filas);

    const libro = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(libro, hoja, "Pedidos");

    const nombreArchivo = desde && hasta
        ? `MrWings_Ventas_${desde}_${hasta}.xlsx`
        : "MrWings_Pedidos.xlsx";

    XLSX.writeFile(libro, nombreArchivo);

});
// =====================================
// RECUPERAR SESIÓN
// =====================================

if (token) {

    mostrarPanel();

    cargarPedidos();

}
// =====================================
// AVISOS AL CLIENTE POR WHATSAPP
// =====================================

function mostrarBotonWhatsApp(pedido, estado) {

    const mensajes = {

        "Preparando":
            `🍗 ¡Hola ${pedido.cliente}! Tu pedido ${pedido.numero_pedido} de MrWingsAlcoy ya está en preparación. Estamos cocinando tus alitas para que las disfrutes recién hechas.`,

        "En reparto":
            `🛵 ¡Hola ${pedido.cliente}! Tu pedido ${pedido.numero_pedido} de MrWingsAlcoy está en camino. Nuestro repartidor ya va hacia tu dirección. ¡Muy pronto lo tendrás!`,

        "Entregado":
            `✅ ¡Hola ${pedido.cliente}! Tu pedido ${pedido.numero_pedido} ha sido entregado. Gracias por confiar en MrWingsAlcoy. ¡Esperamos verte pronto!`

    };

    const telefono = String(pedido.telefono || "")
        .replace(/\D/g, "");

    if (!telefono) {
        alert("Este pedido no tiene un teléfono válido.");
        return;
    }

    // SI EL TELÉFONO NO TIENE PREFIJO, AÑADIR ESPAÑA
    const telefonoWhatsApp = telefono.startsWith("34")
        ? telefono
        : "34" + telefono;

    const mensaje = mensajes[estado];

    if (!mensaje) return;

    const enlace = document.createElement("a");

    enlace.href =
        `https://wa.me/${telefonoWhatsApp}?text=${encodeURIComponent(mensaje)}`;

    enlace.target = "_blank";
    enlace.rel = "noopener noreferrer";
    enlace.className = "btn-admin mt-2";

    enlace.style.display = "block";
    enlace.style.textAlign = "center";
    enlace.textContent = "📲 Avisar al cliente por WhatsApp";

    const botonGuardar = document.querySelector(
        `.guardar-estado[data-id="${Number(pedido.id)}"]`
    );

    if (botonGuardar) {
        botonGuardar.insertAdjacentElement("afterend", enlace);
    }

}
// =====================================
// MODO DE PRUEBAS
// =====================================

async function cargarModoPruebas() {

    const boton = document.getElementById("toggle-modo-pruebas");
    const estado = document.getElementById("estado-modo-pruebas");

    try {
        const resultado = await llamarAPI({
            action: "consultar_modo_pruebas"
        });

        if (!resultado.success) {
            throw new Error("No se pudo consultar la configuración");
        }

        boton.dataset.activado = resultado.modoPruebas;

        boton.textContent = resultado.modoPruebas
            ? "🟠 DESACTIVAR MODO DE PRUEBAS"
            : "🟢 ACTIVAR MODO DE PRUEBAS";

        estado.textContent = resultado.modoPruebas
            ? "Modo de pruebas ACTIVADO. Los nuevos pedidos serán de prueba."
            : "Modo de pruebas DESACTIVADO. Los nuevos pedidos serán reales.";

    } catch (error) {
        estado.textContent = error.message;
    }
}

document.getElementById("toggle-modo-pruebas")
    .addEventListener("click", async function () {

        const activado = this.dataset.activado !== "true";

        this.disabled = true;

        try {
            await llamarAPI({
                action: "cambiar_modo_pruebas",
                activado: activado
            });

            await cargarModoPruebas();

        } catch (error) {
            document.getElementById("estado-modo-pruebas").textContent =
                error.message;
        } finally {
            this.disabled = false;
        }
    });

// =====================================
// FORMATEAR FECHAS DE LOS CANJES
// =====================================

function formatearFechaCanje(fecha) {

    if (!fecha) return "Fecha no disponible";

    const fechaUTC = new Date(
        fecha.replace(" ", "T") + "Z"
    );

    if (isNaN(fechaUTC.getTime())) {
        return fecha;
    }

    return fechaUTC.toLocaleString("es-ES", {
        timeZone: "Europe/Madrid",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

// =====================================
// CONSULTAR HISTORIAL DE FIDELIDAD
// =====================================

async function buscarHistorialFidelidad() {

    const telefonoInput = document.getElementById(
        "telefono-historial-fidelidad"
    );

    const resultadoHTML = document.getElementById(
        "resultado-historial-fidelidad"
    );

    let telefono = telefonoInput.value.replace(/\D/g, "");

    if (telefono.startsWith("0034")) {
        telefono = telefono.substring(2);
    }

    if (telefono.length === 9) {
        telefono = "34" + telefono;
    }

    if (telefono.length < 9) {
        alert("Introduce un teléfono válido.");
        return;
    }

    resultadoHTML.innerHTML = "<p>Consultando movimientos...</p>";

    try {

        const resultado = await llamarAPI({
            action: "admin_fidelidad_historial",
            telefono
        });

        if (!resultado.success) {
            throw new Error("No se pudo consultar el historial.");
        }

        const movimientos = resultado.movimientos || [];

        if (movimientos.length === 0) {
            resultadoHTML.innerHTML = `
                <p>📭 Este cliente todavía no tiene movimientos registrados.</p>
            `;
            return;
        }

        resultadoHTML.innerHTML = "";

        movimientos.forEach(movimiento => {

            const tarjeta = document.createElement("div");
            tarjeta.className = "tarjeta-canje";

            const esSello = movimiento.tipo === "sello";

            tarjeta.innerHTML = `
                <strong>
                    ${esSello ? "🟠 SELLOS GANADOS" : "🏆 PREMIO CANJEADO"}
                </strong>

                <p>📞 Teléfono: ${escapar(movimiento.telefono)}</p>
                <p>📋 Pedido: ${escapar(movimiento.numero_pedido || "No asociado")}</p>
                <p>🔢 Cantidad: ${escapar(movimiento.cantidad)}</p>
                <p>📅 Fecha: ${escapar(formatearFechaCanje(movimiento.fecha))}</p>
            `;

            resultadoHTML.appendChild(tarjeta);

        });

    } catch (error) {

        resultadoHTML.innerHTML = `
            <p>Error: ${escapar(error.message)}</p>
        `;
    }
}

// BOTÓN PARA CONSULTAR HISTORIAL DE FIDELIDAD
document.getElementById("btn-buscar-historial-fidelidad")
    .addEventListener("click", buscarHistorialFidelidad);

// PERMITIR CONSULTAR PULSANDO ENTER
document.getElementById("telefono-historial-fidelidad")
    .addEventListener("keydown", function(event) {
        if (event.key === "Enter") {
            buscarHistorialFidelidad();
        }
    });

// =====================================
// GESTIÓN DE SOLICITUDES DE CANJE
// =====================================

async function cargarSolicitudesCanje() {

    const contenedor = document.getElementById("lista-solicitudes-canje");

    contenedor.innerHTML = "<p>Consultando solicitudes...</p>";

    try {

        const resultado = await llamarAPI({
            action: "admin_canje_list"
        });

        if (!resultado.success) {
            throw new Error("No se pudieron cargar las solicitudes.");
        }

        const solicitudes = resultado.solicitudes || [];

// SEPARAR SOLICITUDES POR ESTADO
const solicitudesPendientes = solicitudes.filter(
    solicitud => solicitud.estado === "Pendiente"
);

const solicitudesEntregadas = solicitudes.filter(
    solicitud => solicitud.estado === "Entregado"
);

        // ACTUALIZAR CONTADOR DE PREMIOS PENDIENTES
const contadorCanjes = document.getElementById(
    "contador-canjes-pendientes"
);

const pendientes = solicitudesPendientes.length;

if (contadorCanjes) {
    contadorCanjes.textContent =
        `🟠 ${pendientes} ${pendientes === 1 ? "PENDIENTE" : "PENDIENTES"}`;
}
contenedor.innerHTML = solicitudesPendientes.length === 0
    ? "<p>🟢 No tienes premios pendientes de entregar.</p>"
    : "";

        solicitudesPendientes.forEach(solicitud => {

            const tarjeta = document.createElement("div");

            tarjeta.className = "tarjeta-canje";    

            const informacion = document.createElement("div");

            informacion.innerHTML = `
<span class="estado-canje ${solicitud.estado === "Pendiente" ? "canje-pendiente" : "canje-entregado"}">
    ${solicitud.estado === "Pendiente" ? "🟠 PENDIENTE" : "✅ ENTREGADO"}
</span>
                <p>Cliente: ${solicitud.cliente || "Sin nombre"}</p>
                <p>Teléfono: ${solicitud.telefono}</p>
                <p>Pedido: ${solicitud.numero_pedido}</p>
                <p>Fecha: ${solicitud.fecha_solicitud}</p>
                <p>Premio: 6 alitas gratis</p>
            `;

            tarjeta.appendChild(informacion);

            if (solicitud.estado === "Pendiente") {

                const boton = document.createElement("button");

                boton.textContent = "🎁 CONFIRMAR ENTREGA DEL PREMIO";
                boton.style.marginTop = "10px";

                boton.onclick = async () => {

                    if (!confirm("¿Confirmas que has entregado las 6 alitas gratis?")) {
                        return;
                    }

                    boton.disabled = true;
                    boton.textContent = "PROCESANDO...";

                    try {

                        await llamarAPI({
                            action: "admin_canje_update",
                            id: solicitud.id
                        });

                        alert("Premio entregado correctamente.");

                        await cargarSolicitudesCanje();

                    } catch (error) {

                        alert(error.message);
                        boton.disabled = false;
                        boton.textContent = "🎁 CONFIRMAR ENTREGA DEL PREMIO";
                    }
                };

                tarjeta.appendChild(boton);
            }

            contenedor.appendChild(tarjeta);
        });

// =====================================
// HISTORIAL DE PREMIOS ENTREGADOS
// =====================================

const historial = document.getElementById(
    "historial-solicitudes-canje"
);

historial.innerHTML = "";

if (solicitudesEntregadas.length === 0) {

    historial.innerHTML = `
        <p>📭 Todavía no hay premios entregados.</p>
    `;

} else {

    solicitudesEntregadas.forEach(solicitud => {

        const tarjeta = document.createElement("div");

        tarjeta.className = "tarjeta-canje tarjeta-canje-entregado";

        tarjeta.innerHTML = `
            <span class="estado-canje canje-entregado">
                ✅ PREMIO ENTREGADO
            </span>

            <p>👤 Cliente: <strong>${escapar(solicitud.cliente || "Sin nombre")}</strong></p>
            <p>📞 Teléfono: ${escapar(solicitud.telefono)}</p>
            <p>📋 Pedido: ${escapar(solicitud.numero_pedido)}</p>
            <p>📅 Solicitud: ${escapar(formatearFechaCanje(solicitud.fecha_solicitud))}</p>
            <p>🏆 Entregado: ${escapar(formatearFechaCanje(solicitud.fecha_entrega))}</p>
            <p>🎁 Premio: <strong>6 alitas gratis</strong></p>
        `;

        historial.appendChild(tarjeta);

    });

}

    } catch (error) {

        contenedor.innerHTML = `<p>Error: ${error.message}</p>`;
    }
}


// BOTÓN PARA ACTUALIZAR SOLICITUDES

document.getElementById("btn-actualizar-canjes")
    .addEventListener("click", cargarSolicitudesCanje);