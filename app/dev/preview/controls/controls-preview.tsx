"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { SuggestInput } from "@/components/ui/suggest-input";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

type Form = { country: string; day: string; time: string; hotel: string; note: string };

export function ControlsPreview() {
  const [city, setCity] = useState("baku");
  const [date, setDate] = useState("2026-12-10");
  const [time, setTime] = useState("09:30");
  const [range, setRange] = useState(1);
  const [submitted, setSubmitted] = useState<Form | null>(null);
  const { register, handleSubmit, reset } = useForm<Form>({ defaultValues: { country: "tr", day: "2026-12-24", time: "14:05", hotel: "", note: "" } });
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-8 p-6">
      <section className="card flex flex-col gap-4 p-5" data-testid="controlled">
        <h2 className="text-lg">Controlled</h2>
        <Field label="City" htmlFor="c-city">
          <NativeSelect id="c-city" value={city} onChange={(e) => setCity(e.target.value)}>
            <option value="" disabled>
              Choose a city
            </option>
            <optgroup label="Caucasus">
              <option value="baku">Baku</option>
              <option value="tbilisi">Tbilisi</option>
            </optgroup>
            <optgroup label="Europe">
              <option value="rome">Rome</option>
              <option value="paris" disabled>
                Paris (closed)
              </option>
              <option value="berlin">Berlin</option>
            </optgroup>
          </NativeSelect>
        </Field>
        <Field label="Date" htmlFor="c-date">
          <Input id="c-date" type="date" value={date} min="2026-12-01" onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Time" htmlFor="c-time">
          <Input id="c-time" type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="r" checked={range === 1} onChange={() => setRange(1)} /> One
          <input type="radio" name="r" checked={range === 2} onChange={() => setRange(2)} /> Two
        </label>
        <input type="range" min={0} max={10} defaultValue={4} aria-label="Slider" />
        <Input type="search" placeholder="Search" defaultValue="clear me" />
        <Input type="number" defaultValue={3} />
        <button type="button" title="A tooltip from a title attribute" className="w-fit rounded-lg border px-3 py-1 text-sm">
          Hover me
        </button>
        <p className="num text-sm text-muted" data-testid="controlled-out">
          {city} · {date} · {time}
        </p>
      </section>
      <form className="card flex flex-col gap-4 p-5" onSubmit={handleSubmit(setSubmitted)} data-testid="registered">
        <h2 className="text-lg">react-hook-form</h2>
        <Field label="Country" htmlFor="f-country">
          <NativeSelect id="f-country" {...register("country")}>
            <option value="az">🇦🇿 Azerbaijan</option>
            <option value="tr">🇹🇷 Türkiye</option>
            <option value="ge">🇬🇪 Georgia</option>
          </NativeSelect>
        </Field>
        <Field label="Day" htmlFor="f-day">
          <Input id="f-day" type="date" {...register("day")} />
        </Field>
        <Field label="Time" htmlFor="f-time">
          <Input id="f-time" type="time" {...register("time")} />
        </Field>
        <Field label="Hotel" htmlFor="f-hotel">
          <SuggestInput id="f-hotel" suggestions={["Hilton Baku", "Four Seasons", "Fairmont Flame Towers"]} {...register("hotel")} />
        </Field>
        <Field label="Required note" htmlFor="f-note">
          <Input id="f-note" required {...register("note")} />
        </Field>
        <div className="flex gap-2">
          <Button type="submit">Submit</Button>
          <Button type="button" variant="secondary" onClick={() => reset({ country: "ge", day: "2027-01-02", time: "07:45", hotel: "x", note: "n" })}>
            Reset to other values
          </Button>
        </div>
        <pre className="text-xs" data-testid="registered-out">
          {JSON.stringify(submitted)}
        </pre>
      </form>
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="secondary" data-testid="open-dialog">
            Open controls in a dialog
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>In a dialog</DialogTitle>
            <DialogDescription>Pickers must stay open inside a modal.</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <Field label="Hotel" htmlFor="d-hotel">
              <SuggestInput id="d-hotel" suggestions={["Hilton Baku", "Four Seasons", "Fairmont Flame Towers"]} />
            </Field>
            <Field label="City" htmlFor="d-city">
              <NativeSelect id="d-city" value={city} onChange={(e) => setCity(e.target.value)}>
                <option value="baku">Baku</option>
                <option value="rome">Rome</option>
                <option value="berlin">Berlin</option>
              </NativeSelect>
            </Field>
            <Field label="Date" htmlFor="d-date">
              <Input id="d-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Time" htmlFor="d-time">
              <Input id="d-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
            <p className="num text-sm text-muted" data-testid="dialog-out">
              {city} · {date} · {time}
            </p>
          </DialogBody>
        </DialogContent>
      </Dialog>
    </main>
  );
}
