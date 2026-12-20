"use client";

import { useState } from "react";
import { Field } from "@/components/ui/field";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { Chip, FilterRow } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";

export function DesignInteractive() {
  const [filter, setFilter] = useState("todas");
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <div className="grid gap-5 rounded-lg border border-line bg-white p-6">
        <Field label="Correo electrónico" help="Lo usamos para enviarte el resumen diario.">
          {(p) => <Input {...p} type="email" placeholder="nombre@ejemplo.com" />}
        </Field>
        <Field label="Importe" error="Escribe un importe mayor que 0 €.">
          {(p) => <Input {...p} defaultValue="0" className="num" inputMode="decimal" />}
        </Field>
        <Field label="Tipo de IVA" optional>
          {(p) => (
            <Select {...p} defaultValue="21">
              <option value="21">21 %</option>
              <option value="9">9 %</option>
              <option value="0">0 %</option>
            </Select>
          )}
        </Field>
        <Field label="Notas" optional>
          {(p) => <Textarea {...p} placeholder="Opcional" />}
        </Field>
        <label className="flex items-center gap-3 text-[0.95rem]">
          <Checkbox defaultChecked /> Facturable
        </label>
        <Field label="Deshabilitado">
          {(p) => <Input {...p} disabled value="STX-2027-0001" readOnly />}
        </Field>
      </div>
      <div className="grid content-start gap-6">
        <FilterRow label="Estado" count="6 facturas">
          {["todas", "borrador", "emitida", "vencida"].map((f) => (
            <Chip key={f} pressed={filter === f} onClick={() => setFilter(f)}>
              {f[0].toUpperCase() + f.slice(1)}
            </Chip>
          ))}
        </FilterRow>
        <div className="flex flex-wrap gap-3">
          <Button variant="ghost" size="sm" onClick={() => toast.success("Cambios guardados.")}>
            Mostrar aviso de éxito
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => toast.error("No hemos podido guardar. Revisa los campos marcados.")}
          >
            Mostrar aviso de error
          </Button>
        </div>
      </div>
    </div>
  );
}
