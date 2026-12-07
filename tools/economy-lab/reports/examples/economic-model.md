# Modelo económico del laboratorio

## 1. Circuitos
CUP se modela como dinero de curso interno con libro de doble partida. NEM y CUP-R
tienen libros separados; la única conexión es la conversión NEM → CUP-R de CADECA,
que no toca ninguna cuenta CUP. No existe ruta CUP-R → CUP.

## 2. Ecuaciones principales
- Producción: `Q = min(trabajadores × productividad × cobertura_energía, insumos_disponibles / coeficiente)`.
- Precio: `p_{t+1} = p_t + α (p* − p_t)`, con `p* = coste_unitario × (1 + margen) × escasez`.
- Escasez: `(cobertura_objetivo / cobertura_actual)^(elasticidad/2)`, acotada a [0,6; 4].
- Nómina privada: `min(salario, caja_disponible / trabajadores) × trabajadores`.
- Recaudación: `base_declarada × tasa`, con `base_declarada = base × (1 − evasión)`.
- M1: efectivo de hogares + efectivo de empresas. M2: M1 + ahorro.
- IPC: suma ponderada de precios relativos de alimentos, bienes, servicios, transporte y vivienda.
- Gini: fórmula estándar sobre efectivo + ahorro por agente.

## 3. Alternativas descartadas
- Subasta de tâtonnement pura: oscila con retardos de producción y no converge.
- Precio fijo administrado: oculta escasez y desabastecimiento.
- Modelo de reserva fraccionaria: no está aprobado y complica la conservación; se fondean préstamos con reservas existentes.

## 4. Agregación
Los agentes se simulan individualmente (hasta 100.000 en pruebas) y la contabilidad
se agrega por región y nivel free/premium. Cada tick verifica que la suma de saldos
individuales coincide con el saldo del lote contable.
