"use client"

import React from "react";
import { ArrowDown } from "lucide-react";
import { Button } from "@/components/ui/button";

const ScrollToBottom = ({ onClick }) => {
  return (
    <div className="mb-2 flex w-full justify-center">
      <Button
        type="button"
        onClick={onClick}
        size="icon"
        aria-label="Scroll to bottom"
        className="rounded-full shadow-md"
      >
        <ArrowDown />
      </Button>
    </div>
  );
};

export default ScrollToBottom;