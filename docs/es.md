# Televisor LG NetCast

Controla desde Gladys los **televisores LG Smart TV con NetCast 3.0 o 4.0** (modelos de 2012 a
2014), en local: apagado, volumen, silencio, canales y todas las teclas del mando. Sin cuenta, sin
nube.

> **Desarrollada sin el hardware: sus comentarios son bienvenidos.** La integración sigue el
> protocolo tal como lo describen los clientes libres (pylgnetcast, Home Assistant) y solo se
> probó con un televisor simulado. Cuéntenos cómo funciona con el suyo:
> [github.com/guim31/gladys-lg-netcast/issues](https://github.com/guim31/gladys-lg-netcast/issues).

## Qué necesita

- Un televisor LG con **NetCast 3.0 o 4.0** (Smart TV 2012-2014: series LM, LA, LN…). Para un
  televisor LG con **webOS** (la mayoría de modelos desde 2014), instale en su lugar la
  integración **LG webOS**.
- El televisor en la misma red que Gladys, con una **dirección IP fija** (reserva DHCP en el
  router).
- El televisor encendido durante el emparejamiento.

## Puesta en marcha

1. Encienda el televisor, escriba su dirección IP en **Televisor 1: dirección** y guarde.
2. Ejecute **Mostrar la clave de emparejamiento en el televisor**: aparece una clave (normalmente
   seis cifras) en la pantalla.
3. Escríbala en **Televisor 1: clave de emparejamiento** y guarde. La clave no cambia: se hace una
   sola vez.
4. Ejecute **Probar la conexión** para comprobarlo y añada el televisor desde la pestaña
   **Descubrir**.

Un segundo televisor va en los campos **Televisor 2**. **Intervalo de actualización** fija cada
cuánto se leen los televisores (10 s por defecto). **Idioma de los nombres de funciones** elige los
nombres de las funciones al añadir el televisor y el idioma de los mensajes.

## El dispositivo de cada televisor

| Función          | Para qué sirve                                                                          |
| ---------------- | --------------------------------------------------------------------------------------- |
| Encendido        | Encendido mientras el televisor responde. En apagado, lo apaga (encender: vea Límites). |
| Volumen          | El volumen (0 a 100); al ajustarlo pulsa Volumen + o − paso a paso.                     |
| Bajar volumen    | Botón: una pulsación de Volumen −.                                                      |
| Subir volumen    | Botón: una pulsación de Volumen +.                                                      |
| Silencio         | Si el sonido está silenciado; también se controla.                                      |
| Canal            | El número del canal en pantalla (0 en una entrada); al ajustarlo cambia de canal.       |
| Canal anterior   | Botón: canal anterior.                                                                  |
| Canal siguiente  | Botón: canal siguiente.                                                                 |
| Nombre del canal | El nombre del canal en pantalla, o de la entrada.                                       |
| Entrada          | La entrada en pantalla: TV, HDMI1, AV…                                                  |

El temporizador de la integración lee el televisor. Cuando deja de responder se muestra apagado,
con la indicación «inaccesible»: en reposo, los televisores NetCast apagan su red.

## Panel de control

- **Mando LG**: el estado del televisor, el canal o la entrada en pantalla, el volumen y los
  botones **Apagar**, **Volumen −**, **Volumen +** y **Silencio**. Cada botón puede ocultarse en los
  ajustes del widget.
- **Teclas LG**: cuatro teclas del mando a elegir (Canal −, Canal +, Inicio y Atrás por defecto;
  flechas, OK, teclas de color, Entrada…). «Ninguna» oculta un hueco. Coloque dos para un teclado
  completo.

Ambos muestran el nombre que dio al televisor en Gladys; deje vacío el ajuste del televisor para el
primero.

## Escenas

Las funciones del dispositivo ya sirven en las escenas: apagar el televisor, ajustar el volumen,
silenciar, poner un canal, o iniciar una escena cuando el televisor se enciende (Encendido pasa a
encendido).

La acción **Pulsar una tecla del mando LG** envía cualquier otra tecla (Inicio, OK, flechas, teclas
de color, Entrada, Guía…) a un televisor, hasta 20 veces seguidas, y da a las acciones siguientes
el número de pulsaciones enviadas.

Ideas: silenciar el televisor cuando suena el timbre; apagarlo cuando todos se han ido; poner el
canal de noticias a las 20 h.

## Solución de problemas

- **«Hace falta emparejar»**: falta la clave; ejecute **Mostrar la clave de emparejamiento en el
  televisor** con el televisor encendido.
- **«El televisor rechaza la clave de emparejamiento»**: muéstrela de nuevo y escríbala tal cual.
- **«El televisor no responde»**: está apagado o su dirección cambió (haga una reserva DHCP).
  Compruebe que nada bloquea el puerto 8080 entre Gladys y el televisor.
- **«Respuesta inesperada»**: seguramente no es un modelo NetCast 3.0/4.0 (webOS, o NetCast 2.0 de
  2011).
- El volumen cambia despacio: estos televisores no tienen orden «fijar volumen», solo Volumen + y
  −, una pulsación cada 0,3 s (50 pulsaciones como máximo por cambio).

## Límites

- **No se encienden por la red**: en reposo, los televisores NetCast apagan su red e ignoran el
  Wake-on-LAN. Enciéndalos con el mando (o con un emisor infrarrojo).
- La entrada es de solo lectura: el protocolo no permite elegirla de forma fiable; la tecla
  **Entrada** las recorre.
- El cambio de canal usa la lista de canales del televisor; un número ausente se teclea cifra a
  cifra.
- Los televisores NetCast 2.0 (2011, protocolo «HDCP») y webOS no son compatibles.
- Un televisor cuyo firmware no da identificador se reconoce por su dirección: manténgala fija.
- Sin relación con LG Electronics. LG y NetCast son marcas de LG Electronics.
